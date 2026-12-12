import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/core/server.ts';

const online = process.env.ONLINE === '1';

test('against the real pokeidle.io: wiki and species through MCP', { skip: !online && 'run with ONLINE=1' }, async () => {
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  await createServer().connect(serverSide);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(clientSide);

  const names = (await client.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(names, ['species', 'species_search', 'wiki_chapter', 'wiki_chapters', 'wiki_search']);

  const text = async (name: string, args: Record<string, unknown>) => {
    const r = await client.callTool({ name, arguments: args });
    assert.equal(r.isError, false, JSON.stringify(r.content));
    return (r.content as { text: string }[])[0].text;
  };

  assert.match(await text('wiki_chapters', {}), /- pvp: /);
  const pvp = await text('wiki_chapter', { id: 'pvp' });
  assert.match(pvp, /tabuleiro/i);
  assert.match(pvp, /game version \d+\.\d+/);
  assert.match(await text('wiki_search', { term: 'alcance' }), /id: pvp/);

  const charizard = await text('species', { name: 'charizard' });
  assert.match(charizard, /## Charizard \(#6\)/);
  assert.match(charizard, /Mega Charizard X/);
  assert.match(charizard, /Range: 3 \(ranged\)/);
  assert.match(charizard, /\| Flamethrower \| FIRE \| SPECIAL \| 90 \|/);

  const typo = await client.callTool({ name: 'species', arguments: { name: 'dragonit' } });
  assert.equal(typo.isError, true);
  assert.match((typo.content as { text: string }[])[0].text, /Dragonite/);

  const dragons = await text('species_search', { type: 'DRAGON', range: 'melee', limit: 3 });
  assert.match(dragons, /species match; showing 3/);
  assert.match(dragons, /range 1/);
  await client.close();
});
