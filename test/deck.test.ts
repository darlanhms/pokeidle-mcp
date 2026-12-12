import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { DeckBridge, DeckServerData, enableBridge, readBridgeConfig } from '../src/core/deck.ts';
import { stat } from 'node:fs/promises';
import type { FetchLike } from '../src/core/game-site.ts';
import { firstAvailable, noServerData } from '../src/core/server-data.ts';

const dirs: string[] = [];
after(() => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));

test('the bridge config is read only when the file exists and is complete', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'deck-'));
  dirs.push(dir);
  assert.equal(await readBridgeConfig(dir), null);
  await writeFile(join(dir, 'mcp-bridge.json'), '{"port": 47615}');
  assert.equal(await readBridgeConfig(dir), null);
  await writeFile(join(dir, 'mcp-bridge.json'), '{"port": 47615, "token": "abcdefghijklmnop"}');
  assert.deepEqual(await readBridgeConfig(dir), { port: 47615, token: 'abcdefghijklmnop' });
});

test('the deck is called on 127.0.0.1 with the token, as a GET', async () => {
  let seen: { url: string; init?: RequestInit } | null = null;
  const fetchImpl: FetchLike = async (url, init) => {
    seen = { url, init };
    return Response.json({ at: 5, values: { tabelaTipos: { FIRE: { GRASS: 2 } } } });
  };
  const data = await new DeckServerData(new DeckBridge({ port: 47615, token: 'secret-token-123456' }, fetchImpl)).get();
  assert.equal(seen!.url, 'http://127.0.0.1:47615/server-data');
  assert.equal(seen!.init?.method, 'GET');
  assert.equal((seen!.init?.headers as Record<string, string>).authorization, 'Bearer secret-token-123456');
  assert.deepEqual(data?.values.tabelaTipos, { FIRE: { GRASS: 2 } });
});

test('a closed deck or an error answer just means no data', async () => {
  const closed: FetchLike = async () => {
    throw new TypeError('fetch failed');
  };
  assert.equal(await new DeckServerData(new DeckBridge({ port: 1, token: 'x'.repeat(16) }, closed)).get(), null);
  const noRules: FetchLike = async () => Response.json({ error: 'no open account' }, { status: 503 });
  await assert.rejects(new DeckBridge({ port: 1, token: 'x'.repeat(16) }, noRules).get('/server-data'), /503: no open account/);
});

test('firstAvailable falls back to the next source', async () => {
  const chart = { get: async () => ({ origin: 'repo', at: 1, values: { tabelaTipos: {} } }) };
  assert.equal((await firstAvailable(noServerData, chart).get())?.origin, 'repo');
  assert.equal(await firstAvailable(noServerData).get(), null);
});

test('enabling the bridge creates a private config once, and never without the deck installed', async () => {
  assert.equal(await enableBridge(join(tmpdir(), 'no-deck-here-' + Date.now())), 'deck-not-installed');
  const dir = await mkdtemp(join(tmpdir(), 'deck-'));
  dirs.push(dir);
  assert.equal(await enableBridge(dir), 'enabled');
  const config = await readBridgeConfig(dir);
  assert.equal(config?.port, 47615);
  assert.match(config!.token, /^[0-9a-f]{48}$/);
  assert.equal((await stat(join(dir, 'mcp-bridge.json'))).mode & 0o777, 0o600);
  assert.equal(await enableBridge(dir), 'already-enabled');
  assert.deepEqual(await readBridgeConfig(dir), config);
});
