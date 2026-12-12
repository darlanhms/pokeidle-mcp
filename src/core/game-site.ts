/**
 * The only place in this project that talks to the network.
 *
 * Every request goes to the public game site, is a plain GET without cookies or credentials, and refuses
 * redirects (so it can never be bounced to another host). `installNetworkGuard` also locks the process-wide
 * `fetch` and `WebSocket`, so code downloaded from the game and executed here cannot reach anywhere else either.
 */

export const GAME_ORIGIN = 'https://pokeidle.io';

const USER_AGENT = 'pokeidle-mcp (+https://github.com/darlanhms/pokeidle-mcp)';

export class BlockedRequestError extends Error {}

export function assertGameUrl(url: string | URL): URL {
  const parsed = new URL(url);
  if (parsed.origin !== GAME_ORIGIN) throw new BlockedRequestError(`Blocked request to ${parsed.origin}: only ${GAME_ORIGIN} is allowed`);
  return parsed;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export async function getFromGame(url: string | URL, fetchImpl: FetchLike = originalFetch): Promise<Response> {
  const target = assertGameUrl(url);
  return fetchImpl(target.href, {
    method: 'GET',
    redirect: 'error',
    credentials: 'omit',
    headers: { 'user-agent': USER_AGENT },
  });
}

const originalFetch: FetchLike = globalThis.fetch.bind(globalThis);
let guardInstalled = false;

export function installNetworkGuard(): void {
  if (guardInstalled) return;
  guardInstalled = true;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (method !== 'GET') throw new BlockedRequestError(`Blocked ${method} request: only GET is allowed`);
    return getFromGame(url);
  }) as typeof fetch;
  globalThis.WebSocket = class {
    constructor() {
      throw new BlockedRequestError('WebSocket is disabled in pokeidle-mcp');
    }
  } as unknown as typeof WebSocket;
}
