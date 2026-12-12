import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BlockedRequestError, assertGameUrl, getFromDeck, getFromGame, installNetworkGuard } from '../src/core/game-site.ts';

test('only the game origin is accepted', () => {
  assert.equal(assertGameUrl('https://pokeidle.io/shared/x.mjs').pathname, '/shared/x.mjs');
  for (const url of ['https://evil.test/', 'http://pokeidle.io/', 'https://pokeidle.io.evil.test/', 'https://api.pokeidle.io/']) {
    assert.throws(() => assertGameUrl(url), BlockedRequestError, url);
  }
});

test('requests to the game are plain GETs, without credentials, refusing redirects', async () => {
  let seen: { url: string; init?: RequestInit } | null = null;
  await getFromGame('https://pokeidle.io/app', async (url, init) => {
    seen = { url, init };
    return new Response('ok');
  });
  assert.equal(seen!.url, 'https://pokeidle.io/app');
  assert.equal(seen!.init?.method, 'GET');
  assert.equal(seen!.init?.redirect, 'error');
  assert.equal(seen!.init?.credentials, 'omit');
  assert.equal(seen!.init?.body, undefined);
});

test('deck requests only go to 127.0.0.1, on a valid port and path', async () => {
  let url = '';
  await getFromDeck(47615, '/server-data', 'token', async (u) => {
    url = u;
    return new Response('{}');
  });
  assert.equal(url, 'http://127.0.0.1:47615/server-data');
  await assert.rejects(getFromDeck(0, '/x', 't'), BlockedRequestError);
  await assert.rejects(getFromDeck(47615, '@evil.test/x', 't'), BlockedRequestError);
});

test('after the guard is installed, any code in the process is limited to GETs on the game site', async () => {
  installNetworkGuard();
  await assert.rejects(fetch('https://evil.test/steal'), BlockedRequestError);
  await assert.rejects(fetch('https://pokeidle.io/api', { method: 'POST', body: '{}' }), BlockedRequestError);
  await assert.rejects(fetch(new Request('https://evil.test/')), BlockedRequestError);
  assert.throws(() => new WebSocket('wss://pokeidle.io/'), BlockedRequestError);
});
