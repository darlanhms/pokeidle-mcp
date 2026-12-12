import { readFile } from 'node:fs/promises';
import typeChart from '../../data/type-chart.json' with { type: 'json' };

/**
 * Part of the rules is not in the public code: the game server only sends it after login (type chart, shiny
 * chance, team size, gem prices…). When a source like this exists, it fills the gaps in the wiki and the species
 * sheets. This project never logs in: the values come from a snapshot file, from the PokeIdle Deck on the same
 machine (see deck.ts), or, for the type chart only, from the copy kept in this repository.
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

/**
 * The type chart is the same for every player, so a copy exported from the deck is kept in the repository
 * (`data/type-chart.json`, refreshed with `npm run sync-type-chart`). It is the only server value the hosted
 * version has.
 */
export const repositoryTypeChart: ServerDataSource = {
  get: async () =>
    typeChart.tabelaTipos
      ? {
          origin: `type chart exported on ${typeChart.exportedAt} (game ${typeChart.gameVersion})`,
          at: Date.parse(String(typeChart.exportedAt)) || 0,
          values: { tabelaTipos: typeChart.tabelaTipos as Record<string, Record<string, number>> },
        }
      : null,
};

/** The first source that has data wins. */
export function firstAvailable(...sources: ServerDataSource[]): ServerDataSource {
  return {
    get: async () => {
      for (const source of sources) {
        const data = await source.get();
        if (data) return data;
      }
      return null;
    },
  };
}

export const MISSING_SERVER_DATA_NOTICE =
  'Values marked "?" come from the game server and are only sent to a logged-in account; this lookup had none.';
