import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { criarServidor } from '../src/core/servidor.ts';

const online = process.env.ONLINE === '1';

test('contra o pokeidle.io de verdade: wiki e espécies pelo MCP', { skip: !online && 'rode com ONLINE=1' }, async () => {
  const [lado1, lado2] = InMemoryTransport.createLinkedPair();
  await criarServidor().connect(lado1);
  const cliente = new Client({ name: 'teste', version: '0' });
  await cliente.connect(lado2);

  const nomes = (await cliente.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(nomes, ['especie', 'especies_buscar', 'wiki_buscar', 'wiki_capitulo', 'wiki_capitulos']);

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

  const charizard = await texto('especie', { nome: 'charizard' });
  assert.match(charizard, /## Charizard \(#6\)/);
  assert.match(charizard, /Mega Charizard X/);
  assert.match(charizard, /Alcance: 3 \(à distância\)/);
  assert.match(charizard, /\| Flamethrower \| FIRE \| SPECIAL \| 90 \|/);

  const errado = await cliente.callTool({ name: 'especie', arguments: { nome: 'dragonit' } });
  assert.equal(errado.isError, true);
  assert.match((errado.content as { text: string }[])[0].text, /Dragonite/);

  const dragoes = await texto('especies_buscar', { tipo: 'DRAGON', alcance: 'perto', limite: 3 });
  assert.match(dragoes, /espécies batem; mostrando 3/);
  assert.match(dragoes, /alcance 1/);
  await cliente.close();
});
