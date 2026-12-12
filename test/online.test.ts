import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { criarServidor } from '../src/core/servidor.ts';

const online = process.env.ONLINE === '1';

test('contra o pokeidle.io de verdade: lista, lê e busca na wiki pelo MCP', { skip: !online && 'rode com ONLINE=1' }, async () => {
  const [lado1, lado2] = InMemoryTransport.createLinkedPair();
  await criarServidor().connect(lado1);
  const cliente = new Client({ name: 'teste', version: '0' });
  await cliente.connect(lado2);

  const nomes = (await cliente.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(nomes, ['wiki_buscar', 'wiki_capitulo', 'wiki_capitulos']);

  const texto = async (name: string, args: Record<string, unknown>) => {
    const r = await cliente.callTool({ name, arguments: args });
    assert.equal(r.isError, false, JSON.stringify(r.content));
    return (r.content as { text: string }[])[0].text;
  };

  assert.match(await texto('wiki_capitulos', {}), /- pvp: /);
  const pvp = await texto('wiki_capitulo', { id: 'pvp' });
  assert.match(pvp, /tabuleiro/i);
  assert.match(pvp, /versão \d+\.\d+/);
  assert.match(await texto('wiki_buscar', { termo: 'alcance' }), /id: pvp/);
  await cliente.close();
});
