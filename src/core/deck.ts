import { readFile } from 'node:fs/promises';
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
      throw new Error('The PokeIdle Deck is not reachable: is it open, with the MCP bridge enabled?');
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
