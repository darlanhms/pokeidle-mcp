import assert from 'node:assert/strict';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Contexto } from '../src/core/ferramentas.ts';
import { iniciarHttp } from '../src/transports/http.ts';

const wikiFalsa = {
  carregar: async () => ({
    versao: '9.9.9',
    idioma: 'pt',
    dadosDoServidor: null,
    capitulos: [{ id: 'pvp', titulo: 'PvP', grupo: 'Luta', texto: 'Até 5.', incompleto: false }],
  }),
};
const ctx = { wiki: wikiFalsa, especies: {} } as unknown as Contexto;

const http = await iniciarHttp({ porta: 0, host: '127.0.0.1', ctx });
after(() => http.close());
const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;

test('um cliente MCP remoto lista e chama ferramentas por HTTP', async () => {
  const cliente = new Client({ name: 'teste', version: '0' });
  await cliente.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)));
  const nomes = (await cliente.listTools()).tools.map((t) => t.name);
  assert.ok(nomes.includes('wiki_capitulos'));
  const r = await cliente.callTool({ name: 'wiki_capitulos', arguments: {} });
  assert.match((r.content as { text: string }[])[0].text, /- pvp: PvP \(Luta\)/);
  await cliente.close();
});

test('JSON quebrado vira erro de parse do JSON-RPC', async () => {
  const r = await fetch(`${url}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.code, -32700);
});

test('só POST em /mcp; o resto é 404 ou 405', async () => {
  assert.equal((await fetch(`${url}/mcp`)).status, 405);
  assert.equal((await fetch(`${url}/outra`)).status, 404);
  assert.equal((await fetch(url)).status, 200);
});

test('rodando local, recusa Host de fora (DNS rebinding)', async () => {
  // O fetch do Node não deixa trocar o Host; o http cru deixa.
  const status = await new Promise<number>((resolve, reject) => {
    const req = request(`${url}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', host: 'malicioso.test' },
    }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', reject);
    req.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }));
  });
  assert.equal(status, 403);
});
