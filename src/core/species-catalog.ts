import { parse, type ImportDeclaration, type Program } from 'acorn';
import type { GameModules } from './game-modules.ts';

/** A species as the game builds it (`estado.especies`), with moves, megas, adjustments and capture cap applied. */
export interface GameSpecies {
  pokeId: number;
  name: string;
  type1: string;
  type2?: string | null;
  rarity?: string;
  baseHp: number;
  baseAtk: number;
  baseDef: number;
  baseSpAtk: number;
  baseSpDef: number;
  baseSpeed: number;
  huntLevel?: number;
  evolvesToId?: number;
  evolveLevel?: number;
  sellValue?: number;
  priceNpc?: number;
  tetoCaptura?: number;
  loot?: { name: string; chance: number; minCount: number; maxCount: number }[];
  attacks?: unknown[];
  [field: string]: unknown;
}

export interface Catalog {
  version: string;
  species: Map<number, GameSpecies>;
  byName: Map<string, GameSpecies>;
}

/** The `app.js` functions that build the catalog (names as the game defines them); everything else comes from `shared/`. */
const GAME_FUNCTIONS = ['carregarCatalogoEspecies', 'assentarValorDoCatalogo'];

/**
 * The game builds its species catalog inside `app.js` (not exported), merging the `creatures*.json` files with a
 * dozen adjustments from `shared/`. Instead of rewriting that sequence, its code is cut out of the current `app.js`
 * and run here with the same imports, so a new adjustment in the game is picked up automatically.
 *
 * Only these two functions and the `shared/` imports are taken. Nothing else from `app.js` (UI, login, socket)
 * is ever executed; the generated module only receives a `fetch` that reads the game's public JSON files.
 */
export function generateCatalogModule(appJs: string): string {
  const ast = parse(appJs, { ecmaVersion: 'latest', sourceType: 'module' }) as Program;
  const functions = GAME_FUNCTIONS.map((name) => {
    const node = ast.body.find((n) => n.type === 'FunctionDeclaration' && n.id?.name === name);
    if (!node) throw new Error(`The game's app.js no longer has the function ${name}; the catalog needs to be revisited`);
    return appJs.slice(node.start, node.end);
  });
  const imports = ast.body
    .filter((n): n is ImportDeclaration => n.type === 'ImportDeclaration' && String(n.source.value).startsWith('../shared/'))
    .map((n) => appJs.slice(n.start, n.end));

  // `estado`, `SEM_CACHE`, `baixar`, `fetch` and `estagiosDoCatalogo` are the names the game's functions expect.
  return [
    ...imports,
    'const estado = { especies: new Map(), especiePorNome: new Map(), hunts: [] };',
    'const SEM_CACHE = {};',
    'let estagiosDoCatalogo = null;',
    // The game functions call `fetch` themselves; inside this module that name is the public JSON reader below.
    'let fetch = null;',
    'let readJson = null;',
    'async function baixar(url) { return (await readJson(url)).json(); }',
    ...functions,
    'export async function build(reader) {',
    '  fetch = reader;',
    '  readJson = reader;',
    '  await carregarCatalogoEspecies(() => {});',
    '  return estado;',
    '}',
  ].join('\n\n');
}

interface CatalogModule {
  build(readJson: (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>): Promise<{
    especies: Map<number, GameSpecies>;
    especiePorNome: Map<string, GameSpecies>;
  }>;
}

export class SpeciesCatalog {
  private readonly modules: GameModules;
  private current: { version: string; pending: Promise<Catalog> } | null = null;

  constructor(modules: GameModules) {
    this.modules = modules;
  }

  async load(): Promise<Catalog> {
    const version = await this.modules.version();
    if (this.current?.version !== version) {
      const pending = this.build(version);
      this.current = { version, pending };
      pending.catch(() => {
        if (this.current?.pending === pending) this.current = null;
      });
    }
    return this.current.pending;
  }

  private async build(version: string): Promise<Catalog> {
    const { text: appJs } = await this.modules.file('app.js');
    // Same place as app.js on the site, so its `../shared/...` imports resolve the same way.
    const module = await this.modules.importGenerated<CatalogModule>('pokeidle-mcp-catalog.mjs', generateCatalogModule(appJs));
    const state = await module.build(async (url) => {
      try {
        const { data } = await this.modules.json(url);
        return { ok: true, json: async () => data };
      } catch {
        return { ok: false, json: async () => null };
      }
    });
    if (!state.especies.size) throw new Error('The species catalog came out empty');
    return { version, species: state.especies, byName: state.especiePorNome };
  }
}
