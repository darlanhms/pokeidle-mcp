import { garantirDom } from './dom.ts';
import type { ModulosDoJogo } from './modulos-jogo.ts';

export type Idioma = 'pt' | 'en' | 'es';

interface Pokepedia {
  CAPITULOS: { id: string; grupo: string }[];
  tituloDoCapitulo(id: string, lang: Idioma): string;
  tituloDoGrupo(grupo: string, lang: Idioma): string;
  wikiEmTexto(lang: Idioma, dados: object, cabecalho?: string): string;
}

export interface Capitulo {
  id: string;
  titulo: string;
  grupo: string;
  texto: string;
}

export interface WikiCompleta {
  versao: string;
  idioma: Idioma;
  capitulos: Capitulo[];
}

export interface Achado {
  id: string;
  titulo: string;
  ocorrencias: number;
  trechos: string[];
}

export const URL_WIKI = 'pokepedia.mjs';

/** A Pokepédia do jogo: a mesma que o botão "copiar toda a wiki" gera, saída das regras em `shared/`. */
export class Wiki {
  private readonly modulos: ModulosDoJogo;
  private readonly prontas = new Map<string, Promise<WikiCompleta>>();

  constructor(modulos: ModulosDoJogo) {
    this.modulos = modulos;
  }

  async carregar(idioma: Idioma = 'pt'): Promise<WikiCompleta> {
    const versao = await this.modulos.versao();
    const chave = `${versao}|${idioma}`;
    let pronta = this.prontas.get(chave);
    if (!pronta) {
      pronta = this.montar(idioma);
      this.prontas.set(chave, pronta);
      pronta.catch(() => this.prontas.delete(chave));
    }
    return pronta;
  }

  async capitulo(id: string, idioma: Idioma = 'pt'): Promise<{ versao: string; capitulo: Capitulo } | null> {
    const wiki = await this.carregar(idioma);
    const capitulo = wiki.capitulos.find((c) => c.id === id);
    return capitulo ? { versao: wiki.versao, capitulo } : null;
  }

  async buscar(termo: string, idioma: Idioma = 'pt', limite = 8): Promise<{ versao: string; achados: Achado[] }> {
    const wiki = await this.carregar(idioma);
    const agulha = normalizar(termo.trim());
    if (!agulha) return { versao: wiki.versao, achados: [] };
    const achados: Achado[] = [];
    for (const c of wiki.capitulos) {
      const palheiro = normalizar(c.texto);
      const posicoes: number[] = [];
      for (let i = palheiro.indexOf(agulha); i >= 0; i = palheiro.indexOf(agulha, i + agulha.length)) posicoes.push(i);
      const noTitulo = normalizar(c.titulo).includes(agulha);
      if (!posicoes.length && !noTitulo) continue;
      achados.push({
        id: c.id,
        titulo: c.titulo,
        ocorrencias: posicoes.length + (noTitulo ? 1 : 0),
        trechos: posicoes.slice(0, 3).map((i) => trecho(c.texto, i, agulha.length)),
      });
    }
    achados.sort((a, b) => b.ocorrencias - a.ocorrencias);
    return { versao: wiki.versao, achados: achados.slice(0, limite) };
  }

  private async montar(idioma: Idioma): Promise<WikiCompleta> {
    garantirDom();
    const { modulo, versao } = await this.modulos.importar<Pokepedia>(URL_WIKI);
    // Sem o `estado` da conta logada, os trechos que dependem dela (texto da loja, bolas) saem genéricos.
    const texto = modulo.wikiEmTexto(idioma, {});
    return { versao, idioma, capitulos: fatiar(modulo, idioma, texto) };
  }
}

/**
 * A wiki só exporta o texto inteiro (o conversor de HTML para markdown é interno), então os capítulos são
 * recortados pelos títulos `## ...`, na mesma ordem de `CAPITULOS` em que `wikiEmTexto` os escreve.
 */
export function fatiar(modulo: Pick<Pokepedia, 'CAPITULOS' | 'tituloDoCapitulo' | 'tituloDoGrupo'>, idioma: Idioma, texto: string): Capitulo[] {
  const inicios = modulo.CAPITULOS.map((cap) => ({ cap, titulo: modulo.tituloDoCapitulo(cap.id, idioma) }));
  let cursor = 0;
  const marcas = inicios.map(({ cap, titulo }) => {
    const marca = `## ${titulo}\n`;
    const pos = texto.indexOf(marca, cursor);
    if (pos < 0) throw new Error(`Capítulo "${cap.id}" não encontrado no texto da wiki`);
    cursor = pos + marca.length;
    return { cap, titulo, inicio: cursor };
  });
  return marcas.map(({ cap, titulo, inicio }, i) => {
    const fimBruto = i + 1 < marcas.length ? texto.lastIndexOf('## ', marcas[i + 1].inicio - 1) : texto.length;
    const corpo = texto.slice(inicio, fimBruto).replace(/\n# [^\n]*\s*$/, '').trim();
    return { id: cap.id, titulo, grupo: modulo.tituloDoGrupo(cap.grupo, idioma), texto: corpo };
  });
}

function normalizar(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function trecho(texto: string, i: number, tamanho: number): string {
  const ini = Math.max(0, i - 120);
  const fim = Math.min(texto.length, i + tamanho + 120);
  return `${ini > 0 ? '…' : ''}${texto.slice(ini, fim).replace(/\s+/g, ' ').trim()}${fim < texto.length ? '…' : ''}`;
}
