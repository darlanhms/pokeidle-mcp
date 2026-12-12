import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { GameModules } from '../src/core/game-modules.ts';
import type { FetchLike } from '../src/core/game-site.ts';

const SITE: Record<string, string> = {
  '/app': '<script src="app.js?v=9.9.1"></script>',
  '/root.mjs': "import { a } from '../shared/a.mjs';\nimport { b } from './b.mjs';\nexport const total = a + b;",
  '/b.mjs': 'export const b = 2;',
  '/shared/a.mjs': "export { c as a } from './c.mjs';",
  '/shared/c.mjs': 'export const c = 40;',
  '/data.json': '{"ok":true}',
};

const dirs: string[] = [];
after(() => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));

function fakeSite() {
  const requests: string[] = [];
  const fetchImpl: FetchLike = async (url) => {
    const path = new URL(url).pathname;
    requests.push(path);
    const body = SITE[path];
    return new Response(body ?? 'not found', { status: body === undefined ? 404 : 200 });
  };
  return { requests, fetchImpl };
}

async function newDir() {
  const d = await mkdtemp(join(tmpdir(), 'pokeidle-mcp-'));
  dirs.push(d);
  return d;
}

test('imports a module whose import climbs above the site root, the way the browser resolves it', async () => {
  const site = fakeSite();
  const modules = new GameModules({ cacheDir: await newDir(), fetchImpl: site.fetchImpl });
  const { module, version } = await modules.import<{ total: number }>('root.mjs');
  assert.equal(version, '9.9.1');
  assert.equal(module.total, 42);
});

test('a version already downloaded is not downloaded again, not even by another instance', async () => {
  const dir = await newDir();
  await new GameModules({ cacheDir: dir, fetchImpl: fakeSite().fetchImpl }).import('root.mjs');
  const second = fakeSite();
  await new GameModules({ cacheDir: dir, fetchImpl: second.fetchImpl }).import('root.mjs');
  assert.deepEqual(second.requests, ['/app']);
});

test('the game version is read again only after its TTL', async () => {
  const site = fakeSite();
  let now = 0;
  const modules = new GameModules({ cacheDir: await newDir(), fetchImpl: site.fetchImpl, versionTtlMs: 1000, now: () => now });
  await modules.version();
  now = 999;
  await modules.version();
  now = 1000;
  await modules.version();
  assert.equal(site.requests.filter((p) => p === '/app').length, 2);
});

test('json downloads once per version', async () => {
  const site = fakeSite();
  const modules = new GameModules({ cacheDir: await newDir(), fetchImpl: site.fetchImpl });
  assert.deepEqual((await modules.json('data.json')).data, { ok: true });
  await modules.json('data.json');
  assert.equal(site.requests.filter((p) => p === '/data.json').length, 1);
});

test('a missing module becomes an error with its URL', async () => {
  const modules = new GameModules({ cacheDir: await newDir(), fetchImpl: fakeSite().fetchImpl });
  await assert.rejects(modules.import('missing.mjs'), /404 while downloading https:\/\/pokeidle\.io\/missing\.mjs/);
});
