import type { GameModules } from './game-modules.ts';
import { noServerData, type ServerDataSource } from './server-data.ts';
import { SpeciesCatalog, type GameSpecies } from './species-catalog.ts';
import type { Language } from './wiki.ts';

interface GameMove {
  name: string;
  type: string;
  category: string;
  power: number;
  cooldownMs?: number;
  learnLevel?: number;
}

interface GamePassive {
  id: string;
  nome: string;
  tipo: string;
  gatilho: string;
}

interface MegaMeta {
  dex: number;
  base?: number;
  nome: string;
  pedra?: string;
}

/** The game's rule functions used here, by the names its `shared/` modules export them under. */
interface GameRules {
  alcanceDaEspecie(species: GameSpecies): number;
  passivaDaEspecie(species: GameSpecies): GamePassive | null;
  numerosDaPassiva(passive: GamePassive, options?: { decimal?: string }): Record<string, string>;
  megasDaEspecie(pokeId: number): MegaMeta[];
  megaPorPokeId(pokeId: number): MegaMeta | null;
  isMegaPokeId(pokeId: number): boolean;
  efetividade(attack: string, defense1: string, defense2: string | null, chart: Record<string, Record<string, number>>): number;
  dictionaries: Record<string, Record<string, string>>;
}

export const TYPES = [
  'NORMAL', 'FIRE', 'WATER', 'GRASS', 'ELECTRIC', 'ICE', 'FIGHTING', 'POISON', 'GROUND',
  'FLYING', 'PSYCHIC', 'BUG', 'ROCK', 'GHOST', 'DRAGON', 'DARK', 'STEEL', 'FAIRY',
] as const;

export const STATS = ['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'] as const;
export type Stat = (typeof STATS)[number];

export interface SpeciesSheet {
  pokeId: number;
  name: string;
  types: string[];
  rarity: string | null;
  isMega: boolean;
  stats: Record<Stat, number> & { total: number };
  evolution: { from: { name: string; level: number }[]; to: { name: string; level: number } | null };
  megas: { name: string; stone: string | null }[];
  megaOf: string | null;
  pvp: {
    range: number;
    style: 'melee' | 'ranged';
    passive: { name: string; type: string; trigger: string; effect: string } | null;
  };
  pve: {
    huntLevel: number | null;
    captureCap: number | null;
    npcValue: number | null;
    loot: { item: string; chancePct: number; quantity: string }[];
  };
  moves: { name: string; type: string; category: string; power: number; cooldownS: number | null; level: number | null }[];
  defense: { weak: Record<string, number>; resists: Record<string, number>; immune: string[] } | null;
}

export interface SpeciesFilter {
  name?: string;
  type?: string;
  range?: 'melee' | 'ranged' | number;
  passive?: string;
  includeMegas?: boolean;
  sortBy?: Stat | 'total' | 'huntLevel';
  order?: 'desc' | 'asc';
  limit?: number;
}

const RULE_MODULES = ['shared/pvp-tabuleiro.mjs', 'shared/pvp-passivas.mjs', 'shared/megas.mjs', 'shared/tipo-efetividade.mjs', 'i18n.mjs'];

export class Species {
  private readonly modules: GameModules;
  private readonly catalog: SpeciesCatalog;
  private readonly serverData: ServerDataSource;

  constructor(modules: GameModules, serverData: ServerDataSource = noServerData) {
    this.modules = modules;
    this.catalog = new SpeciesCatalog(modules);
    this.serverData = serverData;
  }

  async sheet(
    nameOrId: string | number,
    language: Language = 'pt',
  ): Promise<{ version: string; sheet: SpeciesSheet } | { version: string; suggestions: string[] }> {
    const { version, species, byName } = await this.catalog.load();
    const found = findSpecies(nameOrId, species, byName);
    if (!found) return { version, suggestions: suggest(String(nameOrId), byName) };
    return { version, sheet: await this.buildSheet(found, language) };
  }

  async search(filter: SpeciesFilter, language: Language = 'pt'): Promise<{ version: string; total: number; sheets: SpeciesSheet[] }> {
    const { version, species } = await this.catalog.load();
    const rules = await this.rules();
    const name = filter.name ? normalize(filter.name) : null;
    const type = filter.type?.toUpperCase();
    const passive = filter.passive ? normalize(filter.passive) : null;
    const matches = [...species.values()].filter((s) => {
      if (!filter.includeMegas && rules.isMegaPokeId(s.pokeId)) return false;
      if (name && !normalize(s.name).includes(name)) return false;
      if (type && s.type1 !== type && s.type2 !== type) return false;
      if (filter.range !== undefined) {
        const r = rules.alcanceDaEspecie(s);
        if (filter.range === 'melee' ? r !== 1 : filter.range === 'ranged' ? r === 1 : r !== filter.range) return false;
      }
      if (passive) {
        const p = rules.passivaDaEspecie(s);
        if (!p || (normalize(p.nome) !== passive && normalize(p.id) !== passive)) return false;
      }
      return true;
    });
    const key = filter.sortBy ?? 'total';
    const value = (s: GameSpecies) => (key === 'total' ? total(s) : key === 'huntLevel' ? Number(s.huntLevel) || 0 : statsOf(s)[key]);
    const sign = filter.order === 'asc' ? 1 : -1;
    matches.sort((a, b) => sign * (value(a) - value(b)) || a.pokeId - b.pokeId);
    const picked = matches.slice(0, filter.limit ?? 20);
    return { version, total: matches.length, sheets: await Promise.all(picked.map((s) => this.buildSheet(s, language))) };
  }

  private async rules(): Promise<GameRules> {
    const [board, passives, megas, types, i18n] = await Promise.all(RULE_MODULES.map((m) => this.modules.import<Record<string, unknown>>(m)));
    return {
      ...board.module,
      ...passives.module,
      ...megas.module,
      ...types.module,
      dictionaries: (i18n.module as { _dicionarios: GameRules['dictionaries'] })._dicionarios,
    } as GameRules;
  }

  private async buildSheet(s: GameSpecies, language: Language): Promise<SpeciesSheet> {
    const [{ species }, rules, serverData] = await Promise.all([this.catalog.load(), this.rules(), this.serverData.get()]);
    const nameOf = (id: number) => species.get(id)?.name ?? `#${id}`;
    const t = (key: string, params?: Record<string, string>) => translate(rules.dictionaries, language, key, params);
    const types = [...new Set([s.type1, s.type2].filter((x): x is string => !!x))];
    const range = rules.alcanceDaEspecie(s);
    const passive = rules.passivaDaEspecie(s);
    const megaMeta = rules.megaPorPokeId(s.pokeId);
    const chart = serverData?.values.tabelaTipos;

    return {
      pokeId: s.pokeId,
      name: s.name,
      types,
      rarity: s.rarity ?? null,
      isMega: rules.isMegaPokeId(s.pokeId),
      stats: { ...statsOf(s), total: total(s) },
      evolution: {
        from: [...species.values()].filter((e) => e.evolvesToId === s.pokeId).map((e) => ({ name: e.name, level: Number(e.evolveLevel) || 0 })),
        to: s.evolvesToId ? { name: nameOf(s.evolvesToId), level: Number(s.evolveLevel) || 0 } : null,
      },
      megas: megaMeta ? [] : rules.megasDaEspecie(s.pokeId).map((m) => ({ name: m.nome, stone: m.pedra ?? null })),
      megaOf: megaMeta ? nameOf(megaMeta.base ?? megaMeta.dex) : null,
      pvp: {
        range,
        style: range > 1 ? 'ranged' : 'melee',
        passive: passive && {
          name: passive.nome,
          type: passive.tipo,
          trigger: t(`pvp.pas.gatilho.${passive.gatilho}`),
          effect: t(`pvp.pas.${passive.id}.desc`, rules.numerosDaPassiva(passive, { decimal: language === 'en' ? '.' : ',' })).replace(/<[^>]*>/g, ''),
        },
      },
      pve: {
        huntLevel: s.huntLevel ?? null,
        captureCap: s.tetoCaptura ?? null,
        npcValue: s.sellValue ?? s.priceNpc ?? null,
        loot: (s.loot ?? [])
          .filter((l) => l.chance > 0)
          .sort((a, b) => b.chance - a.chance)
          .map((l) => ({
            item: l.name,
            // Loot chance is stored in thousandths of a percent (100000 = always).
            chancePct: Math.round(l.chance / 10) / 100,
            quantity: l.minCount === l.maxCount ? String(l.minCount) : `${l.minCount}-${l.maxCount}`,
          })),
      },
      moves: ((s.attacks ?? []) as GameMove[]).map((m) => ({
        name: m.name,
        type: m.type,
        category: m.category,
        power: m.power,
        cooldownS: m.cooldownMs != null ? m.cooldownMs / 1000 : null,
        level: m.learnLevel ?? null,
      })),
      defense: chart ? defenseAgainst(types, chart, rules) : null,
    };
  }
}

function defenseAgainst(types: string[], chart: Record<string, Record<string, number>>, rules: GameRules): SpeciesSheet['defense'] {
  const weak: Record<string, number> = {};
  const resists: Record<string, number> = {};
  const immune: string[] = [];
  for (const attack of TYPES) {
    const v = rules.efetividade(attack, types[0], types[1] ?? null, chart);
    if (v === 0) immune.push(attack);
    else if (v > 1) weak[attack] = v;
    else if (v < 1) resists[attack] = v;
  }
  return { weak, resists, immune };
}

function statsOf(s: GameSpecies): Record<Stat, number> {
  return { hp: s.baseHp, atk: s.baseAtk, def: s.baseDef, spAtk: s.baseSpAtk, spDef: s.baseSpDef, speed: s.baseSpeed };
}

function total(s: GameSpecies): number {
  return s.baseHp + s.baseAtk + s.baseDef + s.baseSpAtk + s.baseSpDef + s.baseSpeed;
}

function translate(dictionaries: GameRules['dictionaries'], language: Language, key: string, params?: Record<string, string>): string {
  const phrase = dictionaries[language]?.[key] ?? dictionaries.pt?.[key];
  if (phrase === undefined) return '';
  return params ? phrase.replace(/\{(\w+)\}/g, (whole, k: string) => params[k] ?? whole) : phrase;
}

function findSpecies(nameOrId: string | number, species: Map<number, GameSpecies>, byName: Map<string, GameSpecies>): GameSpecies | null {
  const id = Number(nameOrId);
  if (Number.isInteger(id) && species.has(id)) return species.get(id)!;
  const target = normalize(String(nameOrId));
  for (const [name, s] of byName) if (normalize(name) === target) return s;
  return null;
}

function suggest(term: string, byName: Map<string, GameSpecies>): string[] {
  const target = normalize(term);
  const names = [...byName.keys()];
  const containing = names.filter((n) => normalize(n).includes(target) || target.includes(normalize(n)));
  if (containing.length) return containing.slice(0, 8);
  return names
    .map((n) => ({ n, d: editDistance(target, normalize(n)) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 5)
    .map((x) => x.n);
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length];
}

function normalize(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}
