import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LambdaFunctionURLEvent, LambdaFunctionURLResult, ScheduledEvent } from 'aws-lambda';
import type { ToolContext } from '../src/core/tools.ts';
import { createHandler } from '../src/transports/lambda.ts';

type Response = Exclude<LambdaFunctionURLResult, string>;

const TOKEN = 'abcdefghijklmnop1234';
const PUBLIC_KEY = 'public0123456789abcd';
let warmUps = 0;
const ctx = {
  wiki: {
    load: async () => {
      warmUps++;
      return { version: '9.9.9', language: 'pt', serverData: null, chapters: [{ id: 'pvp', title: 'PvP', group: 'Luta', text: 'x', incomplete: false }] };
    },
  },
  species: { search: async () => ({ version: '9.9.9', total: 0, sheets: [] }) },
} as unknown as ToolContext;
const handler = createHandler([TOKEN, PUBLIC_KEY], ctx);

function event(path: string, body: unknown, method = 'POST'): LambdaFunctionURLEvent {
  return {
    rawPath: path,
    body: typeof body === 'string' ? body : JSON.stringify(body),
    isBase64Encoded: false,
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    requestContext: { domainName: 'x.lambda-url.us-east-2.on.aws', http: { method } },
  } as unknown as LambdaFunctionURLEvent;
}

const call = async (e: LambdaFunctionURLEvent) => (await handler(e)) as Response;

test('with the token in the path, it answers MCP', async () => {
  const r = await call(event(`/mcp/${TOKEN}`, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'wiki_chapters', arguments: {} } }));
  assert.equal(r.statusCode, 200);
  assert.match(JSON.parse(r.body!).result.content[0].text, /- pvp: PvP/);
});

test('the public key answers too', async () => {
  const r = await call(event(`/mcp/${PUBLIC_KEY}`, { jsonrpc: '2.0', id: 1, method: 'tools/list' }));
  assert.equal(r.statusCode, 200);
});

test('without the token, or with another one, it is a 404 that never reaches MCP', async () => {
  assert.equal((await call(event('/mcp', {}))).statusCode, 404);
  assert.equal((await call(event('/mcp/some-other-token-value', {}))).statusCode, 404);
  assert.equal((await call(event('/', {}))).statusCode, 404);
});

test('only POST and valid JSON', async () => {
  assert.equal((await call(event(`/mcp/${TOKEN}`, '', 'GET'))).statusCode, 405);
  assert.equal((await call(event(`/mcp/${TOKEN}`, '{'))).statusCode, 400);
});

test('the schedule only warms up, without HTTP', async () => {
  const before = warmUps;
  assert.equal(await handler({ source: 'aws.events' } as ScheduledEvent), undefined);
  assert.equal(warmUps, before + 1);
});

test('keys that are too short, or no key at all, are refused at startup', () => {
  assert.throws(() => createHandler([TOKEN, 'short'], ctx), /16 characters/);
  assert.throws(() => createHandler(['', ''], ctx), /At least one/);
});
