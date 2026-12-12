import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import pkg from '../package.json' with { type: 'json' };
import { createServer } from '../src/core/server.ts';
import type { ToolContext } from '../src/core/tools.ts';

/**
 * Static checks that keep the "this cannot steal anything" claim verifiable by reading the code. If one of these
 * fails, the change must be reviewed with that claim in mind, not just made to pass.
 */

const ROOT = new URL('..', import.meta.url).pathname;
const NETWORK_MODULE = 'src/core/game-site.ts';

function sourceFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sourceFiles(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : [],
  );
}

const files = sourceFiles('src').map((path) => ({ path: relative(ROOT, join(ROOT, path)), code: readFileSync(join(ROOT, path), 'utf8') }));

test('only game-site.ts makes network requests', () => {
  const outbound = [/\bfetch\s*\(/, /\bXMLHttpRequest\b/, /\bnew\s+WebSocket\b/, /\bundici\b/, /\baxios\b/, /\.request\s*\(/, /\bhttps?\.get\s*\(/];
  for (const { path, code } of files) {
    if (path === NETWORK_MODULE) continue;
    for (const pattern of outbound) assert.doesNotMatch(code, pattern, `${path} uses ${pattern}`);
  }
});

test('no code spawns processes, evaluates strings or opens raw sockets', () => {
  const forbidden = [
    /\beval\s*\(/,
    /\bnew\s+Function\s*\(/,
    /^import(?!\s+type)[^;]*from\s+'node:(child_process|net|tls|dgram|https|worker_threads|vm)'/m,
  ];
  for (const { path, code } of files) {
    for (const pattern of forbidden) assert.doesNotMatch(code, pattern, `${path} matches ${pattern}`);
  }
});

test('the only addresses in the code are the game site, this repository and the local server itself', () => {
  const allowed = [
    /^https:\/\/pokeidle\.io\/?$/,
    /^https:\/\/github\.com\/darlanhms\/pokeidle-mcp$/,
    /^http:\/\/localhost$/,
    /^http:\/\/\$\{host\}:\$\{port\}\/mcp$/,
    // The PokeIdle Deck on this same machine, only through getFromDeck in game-site.ts.
    /^http:\/\/127\.0\.0\.1:\$\{port\}\$\{path\}$/,
    // The Lambda rebuilds the URL of the request it received; nothing is sent there.
    /^https:\/\/\$\{request\.requestContext\.domainName\}\$\{request\.rawPath\}$/,
  ];
  for (const { path, code } of files) {
    for (const [url] of code.matchAll(/(?:https?|wss?):\/\/[^\s'"`)]+/g)) {
      assert.ok(allowed.some((a) => a.test(url)), `${path} mentions ${url}`);
    }
  }
});

test('the runtime dependencies are exactly the known ones', () => {
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ['@modelcontextprotocol/sdk', 'acorn', 'linkedom', 'zod']);
});

test('every tool is declared read-only and non-destructive', async () => {
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  await createServer({ wiki: {}, species: {} } as unknown as ToolContext).connect(serverSide);
  const client = new Client({ name: 'audit', version: '0' });
  await client.connect(clientSide);
  const { tools } = await client.listTools();
  assert.ok(tools.length > 0);
  for (const tool of tools) {
    assert.equal(tool.annotations?.readOnlyHint, true, tool.name);
    assert.equal(tool.annotations?.destructiveHint, false, tool.name);
  }
  await client.close();
});
