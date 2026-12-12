import { readFile } from 'node:fs/promises';

/**
 * Part of the rules is not in the public code: the game server only sends it after login (type chart, shiny
 * chance, team size, gem prices…). When a source like this exists, it fills the gaps in the wiki and the species
 * sheets. This project never logs in; the only built-in source is a JSON snapshot file.
 */
export interface ServerData {
  origin: string;
  /** When the values were read, in ms since epoch. */
  at: number;
  values: Record<string, unknown> & { tabelaTipos?: Record<string, Record<string, number>> };
}

export interface ServerDataSource {
  get(): Promise<ServerData | null>;
}

export const noServerData: ServerDataSource = { get: async () => null };

/** A snapshot saved as JSON: `{ "at": <ms>, "values": { ... } }`. */
export class ServerDataFile implements ServerDataSource {
  private readonly path: string;

  constructor(path: string) {
    this.path = path;
  }

  async get(): Promise<ServerData | null> {
    try {
      const raw = JSON.parse(await readFile(this.path, 'utf8')) as { at?: number; values?: ServerData['values'] };
      if (!raw.values) return null;
      return { origin: `file ${this.path}`, at: Number(raw.at) || 0, values: raw.values };
    } catch {
      return null;
    }
  }
}

export function defaultServerDataSource(): ServerDataSource {
  const path = process.env.POKEIDLE_MCP_SERVER_DATA;
  return path ? new ServerDataFile(path) : noServerData;
}

export const MISSING_SERVER_DATA_NOTICE =
  'Values marked "?" come from the game server and are only sent to a logged-in account; this lookup had none.';
