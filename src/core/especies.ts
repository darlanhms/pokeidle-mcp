import { CatalogoDeEspecies, type EspecieDoJogo } from './catalogo.ts';
import { semDadosDoServidor, type FonteDadosDoServidor } from './dados-servidor.ts';
import type { ModulosDoJogo } from './modulos-jogo.ts';
import type { Idioma } from './wiki.ts';

interface Golpe {
  name: string;
  type: string;
  category: string;
  power: number;
  cooldownMs?: number;
  learnLevel?: number;
}

interface Passiva {
  id: string;
  nome: string;
  tipo: string;
  gatilho: string;
}

interface Regras {
  alcanceDaEspecie(esp: EspecieDoJogo): number;
  passivaDaEspecie(esp: EspecieDoJogo): Passiva | null;
  numerosDaPassiva(p: Passiva, opcoes?: { decimal?: string }): Record<string, string>;
  megasDaEspecie(pokeId: number): MetaMega[];
  megaPorPokeId(pokeId: number): MetaMega | null;
  pokeIdDaMega(meta: MetaMega): number;
  isMegaPokeId(pokeId: number): boolean;
  efetividade(atq: string, def1: string, def2: string | null, tabela: Record<string, Record<string, number>>): number;
  dicionarios: Record<string, Record<string, string>>;
}

interface MetaMega {
  dex: number;
  base?: number;
  nome: string;
  pedra?: string;
  segunda?: boolean;
}

export const TIPOS = [
  'NORMAL', 'FIRE', 'WATER', 'GRASS', 'ELECTRIC', 'ICE', 'FIGHTING', 'POISON', 'GROUND',
  'FLYING', 'PSYCHIC', 'BUG', 'ROCK', 'GHOST', 'DRAGON', 'DARK', 'STEEL', 'FAIRY',
] as const;

export const STATS = ['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'] as const;
export type Stat = (typeof STATS)[number];

export interface Ficha {
  pokeId: number;
  nome: string;
  tipos: string[];
  raridade: string | null;
  mega: boolean;
  stats: Record<Stat, number> & { total: number };
  evolucao: { vemDe: { nome: string; nivel: number }[]; evoluiPara: { nome: string; nivel: number } | null };
  megas: { nome: string; pedra: string | null }[];
  megaDe: string | null;
  pvp: {
    alcance: number;
    estilo: 'corpo a corpo' | 'à distância';
    passiva: { nome: string; tipo: string; quando: string; efeito: string } | null;
  };
  pve: {
    nivelDeHunt: number | null;
    tetoDeCaptura: number | null;
    valorNpc: number | null;
    loot: { item: string; chancePct: number; quantidade: string }[];
  };
  golpes: { nome: string; tipo: string; categoria: string; poder: number; cooldownS: number | null; nivel: number | null }[];
  defesa: { fraco: Record<string, number>; resiste: Record<string, number>; imune: string[] } | null;
}

export interface FiltroEspecies {
  nome?: string;
  tipo?: string;
  alcance?: 'perto' | 'longe' | number;
  passiva?: string;
  incluirMegas?: boolean;
  ordenarPor?: Stat | 'total' | 'nivelDeHunt';
  ordem?: 'desc' | 'asc';
  limite?: number;
}

const MODULOS_DE_REGRAS = ['shared/pvp-tabuleiro.mjs', 'shared/pvp-passivas.mjs', 'shared/megas.mjs', 'shared/tipo-efetividade.mjs', 'i18n.mjs'];

export class Especies {
  private readonly modulos: ModulosDoJogo;
  private readonly catalogo: CatalogoDeEspecies;
  private readonly servidor: FonteDadosDoServidor;

  constructor(modulos: ModulosDoJogo, servidor: FonteDadosDoServidor = semDadosDoServidor) {
    this.modulos = modulos;
    this.catalogo = new CatalogoDeEspecies(modulos);
    this.servidor = servidor;
  }

  async ficha(nomeOuId: string | number, idioma: Idioma = 'pt'): Promise<{ versao: string; ficha: Ficha } | { versao: string; sugestoes: string[] }> {
    const { versao, especies, porNome } = await this.catalogo.carregar();
    const esp = acharEspecie(nomeOuId, especies, porNome);
    if (!esp) return { versao, sugestoes: sugerir(String(nomeOuId), porNome) };
    return { versao, ficha: await this.montarFicha(esp, idioma) };
  }

  async buscar(filtro: FiltroEspecies, idioma: Idioma = 'pt'): Promise<{ versao: string; total: number; fichas: Ficha[] }> {
    const { versao, especies } = await this.catalogo.carregar();
    const regras = await this.regras();
    const nome = filtro.nome ? normalizar(filtro.nome) : null;
    const tipo = filtro.tipo?.toUpperCase();
    const passiva = filtro.passiva ? normalizar(filtro.passiva) : null;
    const lista = [...especies.values()].filter((e) => {
      if (!filtro.incluirMegas && regras.isMegaPokeId(e.pokeId)) return false;
      if (nome && !normalizar(e.name).includes(nome)) return false;
      if (tipo && e.type1 !== tipo && e.type2 !== tipo) return false;
      if (filtro.alcance !== undefined) {
        const a = regras.alcanceDaEspecie(e);
        if (filtro.alcance === 'perto' ? a !== 1 : filtro.alcance === 'longe' ? a === 1 : a !== filtro.alcance) return false;
      }
      if (passiva) {
        const p = regras.passivaDaEspecie(e);
        if (!p || (normalizar(p.nome) !== passiva && normalizar(p.id) !== passiva)) return false;
      }
      return true;
    });
    const chave = filtro.ordenarPor ?? 'total';
    const valor = (e: EspecieDoJogo) => (chave === 'total' ? total(e) : chave === 'nivelDeHunt' ? Number(e.huntLevel) || 0 : statsDe(e)[chave]);
    const sinal = filtro.ordem === 'asc' ? 1 : -1;
    lista.sort((a, b) => sinal * (valor(a) - valor(b)) || a.pokeId - b.pokeId);
    const escolhidas = lista.slice(0, filtro.limite ?? 20);
    return { versao, total: lista.length, fichas: await Promise.all(escolhidas.map((e) => this.montarFicha(e, idioma))) };
  }

  private async regras(): Promise<Regras> {
    const [tabuleiro, passivas, megas, tipos, i18n] = await Promise.all(MODULOS_DE_REGRAS.map((m) => this.modulos.importar<Record<string, unknown>>(m)));
    return {
      ...tabuleiro.modulo,
      ...passivas.modulo,
      ...megas.modulo,
      ...tipos.modulo,
      dicionarios: (i18n.modulo as { _dicionarios: Regras['dicionarios'] })._dicionarios,
    } as Regras;
  }

  private async montarFicha(esp: EspecieDoJogo, idioma: Idioma): Promise<Ficha> {
    const [{ especies }, regras, servidor] = await Promise.all([this.catalogo.carregar(), this.regras(), this.servidor.obter()]);
    const nomeDe = (id: number) => especies.get(id)?.name ?? `#${id}`;
    const t = (chave: string, params?: Record<string, string>) => traduzir(regras.dicionarios, idioma, chave, params);
    const stats = statsDe(esp);
    const tipos = [...new Set([esp.type1, esp.type2].filter((x): x is string => !!x))];
    const alcance = regras.alcanceDaEspecie(esp);
    const passiva = regras.passivaDaEspecie(esp);
    const metaMega = regras.megaPorPokeId(esp.pokeId);
    const golpes = ((esp.attacks ?? []) as Golpe[]).map((g) => ({
      nome: g.name,
      tipo: g.type,
      categoria: g.category,
      poder: g.power,
      cooldownS: g.cooldownMs != null ? g.cooldownMs / 1000 : null,
      nivel: g.learnLevel ?? null,
    }));
    const tabela = servidor?.valores.tabelaTipos;

    return {
      pokeId: esp.pokeId,
      nome: esp.name,
      tipos,
      raridade: esp.rarity ?? null,
      mega: regras.isMegaPokeId(esp.pokeId),
      stats: { ...stats, total: total(esp) },
      evolucao: {
        vemDe: [...especies.values()]
          .filter((e) => e.evolvesToId === esp.pokeId)
          .map((e) => ({ nome: e.name, nivel: Number(e.evolveLevel) || 0 })),
        evoluiPara: esp.evolvesToId ? { nome: nomeDe(esp.evolvesToId), nivel: Number(esp.evolveLevel) || 0 } : null,
      },
      megas: metaMega ? [] : regras.megasDaEspecie(esp.pokeId).map((m) => ({ nome: m.nome, pedra: m.pedra ?? null })),
      megaDe: metaMega ? nomeDe(metaMega.base ?? metaMega.dex) : null,
      pvp: {
        alcance,
        estilo: alcance > 1 ? 'à distância' : 'corpo a corpo',
        passiva: passiva && {
          nome: passiva.nome,
          tipo: passiva.tipo,
          quando: t(`pvp.pas.gatilho.${passiva.gatilho}`),
          efeito: t(`pvp.pas.${passiva.id}.desc`, regras.numerosDaPassiva(passiva, { decimal: idioma === 'en' ? '.' : ',' })).replace(/<[^>]*>/g, ''),
        },
      },
      pve: {
        nivelDeHunt: esp.huntLevel ?? null,
        tetoDeCaptura: esp.tetoCaptura ?? null,
        valorNpc: esp.sellValue ?? esp.priceNpc ?? null,
        loot: (esp.loot ?? [])
          .filter((l) => l.chance > 0)
          .sort((a, b) => b.chance - a.chance)
          .map((l) => ({
            item: l.name,
            // A chance do loot vem em milésimos de porcento (100000 = sempre).
            chancePct: Math.round(l.chance / 10) / 100,
            quantidade: l.minCount === l.maxCount ? String(l.minCount) : `${l.minCount}-${l.maxCount}`,
          })),
      },
      golpes,
      defesa: tabela ? defesaContra(tipos, tabela, regras) : null,
    };
  }
}

function defesaContra(tipos: string[], tabela: Record<string, Record<string, number>>, regras: Regras): Ficha['defesa'] {
  const fraco: Record<string, number> = {};
  const resiste: Record<string, number> = {};
  const imune: string[] = [];
  for (const atq of TIPOS) {
    const v = regras.efetividade(atq, tipos[0], tipos[1] ?? null, tabela);
    if (v === 0) imune.push(atq);
    else if (v > 1) fraco[atq] = v;
    else if (v < 1) resiste[atq] = v;
  }
  return { fraco, resiste, imune };
}

function statsDe(e: EspecieDoJogo): Record<Stat, number> {
  return { hp: e.baseHp, atk: e.baseAtk, def: e.baseDef, spAtk: e.baseSpAtk, spDef: e.baseSpDef, speed: e.baseSpeed };
}

function total(e: EspecieDoJogo): number {
  return e.baseHp + e.baseAtk + e.baseDef + e.baseSpAtk + e.baseSpDef + e.baseSpeed;
}

function traduzir(dic: Regras['dicionarios'], idioma: Idioma, chave: string, params?: Record<string, string>): string {
  const frase = dic[idioma]?.[chave] ?? dic.pt?.[chave];
  if (frase === undefined) return '';
  return params ? frase.replace(/\{(\w+)\}/g, (todo, k: string) => params[k] ?? todo) : frase;
}

function acharEspecie(nomeOuId: string | number, especies: Map<number, EspecieDoJogo>, porNome: Map<string, EspecieDoJogo>): EspecieDoJogo | null {
  const id = Number(nomeOuId);
  if (Number.isInteger(id) && especies.has(id)) return especies.get(id)!;
  const alvo = normalizar(String(nomeOuId));
  for (const [nome, esp] of porNome) if (normalizar(nome) === alvo) return esp;
  return null;
}

function sugerir(termo: string, porNome: Map<string, EspecieDoJogo>): string[] {
  const alvo = normalizar(termo);
  const nomes = [...porNome.keys()];
  const contem = nomes.filter((n) => normalizar(n).includes(alvo) || alvo.includes(normalizar(n)));
  if (contem.length) return contem.slice(0, 8);
  return nomes
    .map((n) => ({ n, d: distancia(alvo, normalizar(n)) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 5)
    .map((x) => x.n);
}

function distancia(a: string, b: string): number {
  const linha = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let anterior = linha[0];
    linha[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const atual = linha[j];
      linha[j] = Math.min(linha[j] + 1, linha[j - 1] + 1, anterior + (a[i - 1] === b[j - 1] ? 0 : 1));
      anterior = atual;
    }
  }
  return linha[b.length];
}

function normalizar(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}
