import { parse, type ImportDeclaration, type Program } from 'acorn';
import type { ModulosDoJogo } from './modulos-jogo.ts';

/** Uma espécie como o jogo a monta (`estado.especies`), já com golpes, megas, ajustes e teto de captura. */
export interface EspecieDoJogo {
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
  [campo: string]: unknown;
}

export interface Catalogo {
  versao: string;
  especies: Map<number, EspecieDoJogo>;
  porNome: Map<string, EspecieDoJogo>;
}

/** As funções do `app.js` que montam o catálogo; o resto delas vem de `shared/`. */
const FUNCOES = ['carregarCatalogoEspecies', 'assentarValorDoCatalogo'];

/**
 * O jogo monta o catálogo de espécies dentro do `app.js` (não exportado), juntando os `creatures*.json` e uma
 * dezena de ajustes de `shared/`. Em vez de reescrever essa sequência, o código dela é recortado do `app.js` da
 * versão atual e rodado aqui, com os mesmos imports. Assim um ajuste novo no jogo entra sozinho.
 */
export function gerarModuloDoCatalogo(appJs: string): string {
  const ast = parse(appJs, { ecmaVersion: 'latest', sourceType: 'module' }) as Program;
  const funcoes = FUNCOES.map((nome) => {
    const no = ast.body.find((n) => n.type === 'FunctionDeclaration' && n.id?.name === nome);
    if (!no) throw new Error(`O app.js do jogo não tem mais a função ${nome}; o catálogo precisa ser revisto`);
    return appJs.slice(no.start, no.end);
  });
  const imports = ast.body
    .filter((n): n is ImportDeclaration => n.type === 'ImportDeclaration' && String(n.source.value).startsWith('../shared/'))
    .map((n) => appJs.slice(n.start, n.end));

  return [
    ...imports,
    'const estado = { especies: new Map(), especiePorNome: new Map(), hunts: [] };',
    'const SEM_CACHE = {};',
    'let estagiosDoCatalogo = null;',
    'let fetch = null;',
    'async function baixar(url) { return (await fetch(url)).json(); }',
    ...funcoes,
    'export async function montar(buscar) {',
    '  fetch = buscar;',
    '  await carregarCatalogoEspecies(() => {});',
    '  return estado;',
    '}',
  ].join('\n\n');
}

interface ModuloCatalogo {
  montar(buscar: (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>): Promise<{
    especies: Map<number, EspecieDoJogo>;
    especiePorNome: Map<string, EspecieDoJogo>;
  }>;
}

export class CatalogoDeEspecies {
  private readonly modulos: ModulosDoJogo;
  private pronto: { versao: string; promessa: Promise<Catalogo> } | null = null;

  constructor(modulos: ModulosDoJogo) {
    this.modulos = modulos;
  }

  async carregar(): Promise<Catalogo> {
    const versao = await this.modulos.versao();
    if (this.pronto?.versao !== versao) {
      const promessa = this.montar(versao);
      this.pronto = { versao, promessa };
      promessa.catch(() => {
        if (this.pronto?.promessa === promessa) this.pronto = null;
      });
    }
    return this.pronto.promessa;
  }

  private async montar(versao: string): Promise<Catalogo> {
    const { texto: appJs } = await this.modulos.arquivo('app.js');
    // Mesmo lugar do app.js no site, para os `../shared/...` resolverem igual.
    const modulo = await this.modulos.importarGerado<ModuloCatalogo>('catalogo-pokeidle-mcp.mjs', gerarModuloDoCatalogo(appJs));
    const estado = await modulo.montar(async (url) => {
      try {
        const { dados } = await this.modulos.json(url);
        return { ok: true, json: async () => dados };
      } catch {
        return { ok: false, json: async () => null };
      }
    });
    if (!estado.especies.size) throw new Error('O catálogo de espécies veio vazio');
    return { versao, especies: estado.especies, porNome: estado.especiePorNome };
  }
}
