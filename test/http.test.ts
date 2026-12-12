import assert from 'node:assert/strict';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { ToolContext } from '../src/core/tools.ts';
import { startHttp } from '../src/transports/http.ts';

const fakeWiki = {
  load: async () => ({
    version: '9.9.9',
    language: 'pt',
    serverData: null,
    chapters: [{ id: 'pvp', title: 'PvP', group: 'Luta', text: 'Até 5.', incomplete: false }],
  }),
};
const ctx = { wiki: fakeWiki, species: {} } as unknown as ToolContext;

const http = await startHttp({ port: 0, host: '127.0.0.1', ctx });
after(() => http.close());
const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;

test('a remote MCP client lists and calls tools over HTTP', async () => {
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)));
  const names = (await client.listTools()).tools.map((t) => t.name);
  assert.ok(names.includes('wiki_chapters'));
  const r = await client.callTool({ name: 'wiki_chapters', arguments: {} });
  assert.match((r.content as { text: string }[])[0].text, /- pvp: PvP \(Luta\)/);
  await client.close();
});

test('broken JSON becomes a JSON-RPC parse error', async () => {
  const r = await fetch(`${url}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.code, -32700);
});

test('only POST on /mcp; anything else is 404 or 405', async () => {
  assert.equal((await fetch(`${url}/mcp`)).status, 405);
  assert.equal((await fetch(`${url}/other`)).status, 404);
  assert.equal((await fetch(url)).status, 200);
});

test('when bound locally, a foreign Host header is refused (DNS rebinding)', async () => {
  // Node's fetch does not allow overriding Host; the raw http client does.
  const status = await new Promise<number>((resolve, reject) => {
    const req = request(
      `${url}/mcp`,
      { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', host: 'evil.test' } },
      (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      },
    );
    req.on('error', reject);
    req.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }));
  });
  assert.equal(status, 403);
});
