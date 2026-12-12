import { randomBytes } from 'node:crypto';
import { access, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { getFromDeck, type FetchLike } from './game-site.ts';
import type { ServerData, ServerDataSource } from './server-data.ts';

export const BRIDGE_FILE = 'mcp-bridge.json';
export const DEFAULT_BRIDGE_PORT = 47615;

export interface BridgeConfig {
  port: number;
  token: string;
}

/** Where the PokeIdle Deck keeps its data, which is also where its bridge file lives. */
export function deckDataDir(): string {
  if (process.env.POKEIDLE_DECK_DIR) return process.env.POKEIDLE_DECK_DIR;
  const id = 'com.darlanhermes.pokeidle-deck';
  if (process.platform === 'win32') return join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), id);
  return join(homedir(), 'Library', 'Application Support', id);
}

export async function readBridgeConfig(dir = deckDataDir()): Promise<BridgeConfig | null> {
  try {
    const config = JSON.parse(await readFile(join(dir, BRIDGE_FILE), 'utf8')) as Partial<BridgeConfig>;
    return typeof config.port === 'number' && typeof config.token === 'string' ? { port: config.port, token: config.token } : null;
  } catch {
    return null;
  }
}

export type EnableResult = 'enabled' | 'already-enabled' | 'deck-not-installed';

/**
 * Turns on the deck's local bridge by creating its config file (port + random token). The deck has no UI for this
 * on purpose: only people who install pokeidle-mcp and keep "Connect to the PokeIdle Deck" on get the bridge. The
 * deck picks it up the next time it starts.
 */
export async function enableBridge(dir = deckDataDir()): Promise<EnableResult> {
  try {
    await access(dir);
  } catch {
    return 'deck-not-installed';
  }
  if (await readBridgeConfig(dir)) return 'already-enabled';
  const config: BridgeConfig = { port: DEFAULT_BRIDGE_PORT, token: randomBytes(24).toString('hex') };
  await writeFile(join(dir, BRIDGE_FILE), `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  return 'enabled';
}

/** Read-only client for the deck bridge on 127.0.0.1 (see `src-tauri/src/mcp_bridge.rs` in the deck repository). */
export class DeckBridge {
  private readonly config: BridgeConfig;
  private readonly fetchImpl?: FetchLike;

  constructor(config: BridgeConfig, fetchImpl?: FetchLike) {
    this.config = config;
    this.fetchImpl = fetchImpl;
  }

  async get<T>(path: string): Promise<T> {
    let response: Response;
    try {
      response = await getFromDeck(this.config.port, path, this.config.token, this.fetchImpl);
    } catch {
      throw new Error('The PokeIdle Deck is not reachable. Open it (or restart it if pokeidle-mcp was just installed) and log in to the game.');
    }
    const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!response.ok) throw new Error(`Deck answered ${response.status}: ${body?.error ?? 'no details'}`);
    return body as T;
  }
}

/** Server rules read from the deck, cached briefly so one question does not hit the page several times. */
export class DeckServerData implements ServerDataSource {
  private readonly deck: DeckBridge;
  private readonly ttlMs: number;
  private cached: { at: number; data: ServerData | null } | null = null;

  constructor(deck: DeckBridge, ttlMs = 60_000) {
    this.deck = deck;
    this.ttlMs = ttlMs;
  }

  async get(): Promise<ServerData | null> {
    if (this.cached && Date.now() - this.cached.at < this.ttlMs) return this.cached.data;
    let data: ServerData | null = null;
    try {
      const snapshot = await this.deck.get<{ at: number; values: ServerData['values'] }>('/server-data');
      data = { origin: 'PokeIdle Deck (logged-in account on this machine)', at: snapshot.at, values: snapshot.values };
    } catch {
      data = null;
    }
    this.cached = { at: Date.now(), data };
    return data;
  }
}
