import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface OpcoesModulos {
  base?: string;
  pastaCache?: string;
  fetch?: typeof fetch;
  /** Por quanto tempo a versão do jogo lida vale antes de perguntar de novo. */
  validadeVersaoMs?: number;
  agora?: () => number;
}

const IMPORTS = /(?:import|export)\s*(?:[^'"`;]*?\sfrom\s*)?['"]([^'"]+\.m?js)['"]|import\(\s*['"]([^'"]+\.m?js)['"]\s*\)/g;

export function pastaCachePadrao(): string {
  if (process.env.POKEIDLE_MCP_CACHE) return process.env.POKEIDLE_MCP_CACHE;
  const xdg = process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
  return join(xdg, 'pokeidle-mcp');
}

/**
 * Baixa os módulos ES que o jogo serve (a wiki, as regras em `shared/`) e os importa no Node.
 * Cada versão do jogo ganha a própria pasta, então uma atualização nunca mistura arquivos velhos e novos.
 */
export class ModulosDoJogo {
  readonly base: string;
  readonly pastaCache: string;
  private readonly fetch: typeof fetch;
  private readonly validadeVersaoMs: number;
  private readonly agora: () => number;
  private versaoLida: { versao: string; em: number } | null = null;
  private readonly grafos = new Map<string, Promise<void>>();

  constructor(opcoes: OpcoesModulos = {}) {
    this.base = opcoes.base ?? 'https://pokeidle.io/';
    this.pastaCache = opcoes.pastaCache ?? pastaCachePadrao();
    this.fetch = opcoes.fetch ?? globalThis.fetch;
    this.validadeVersaoMs = opcoes.validadeVersaoMs ?? 10 * 60_000;
    this.agora = opcoes.agora ?? Date.now;
  }

  async versao(): Promise<string> {
    if (this.versaoLida && this.agora() - this.versaoLida.em < this.validadeVersaoMs) return this.versaoLida.versao;
    const html = await this.texto(new URL('app', this.base).href);
    const versao = html.match(/app\.js\?v=([0-9][0-9.]*)/)?.[1];
    if (!versao) throw new Error('Não achei a versão do jogo na página /app');
    this.versaoLida = { versao, em: this.agora() };
    return versao;
  }

  async importar<T = Record<string, unknown>>(caminho: string): Promise<{ modulo: T; versao: string }> {
    const versao = await this.versao();
    const pasta = join(this.pastaCache, versao);
    const url = new URL(caminho, this.base).href;
    await this.baixarGrafo(url, pasta);
    const modulo = (await import(pathToFileURL(this.arquivoDe(url, pasta)).href)) as T;
    return { modulo, versao };
  }

  async json<T = unknown>(caminho: string): Promise<{ dados: T; versao: string }> {
    const { texto, versao } = await this.arquivo(caminho);
    return { dados: JSON.parse(texto) as T, versao };
  }

  /** Um arquivo qualquer do site, guardado no cache da versão. */
  async arquivo(caminho: string): Promise<{ texto: string; versao: string }> {
    const versao = await this.versao();
    const url = new URL(caminho, this.base).href;
    const arquivo = this.arquivoDe(url, join(this.pastaCache, versao));
    if (!(await existe(arquivo))) await gravar(arquivo, await this.texto(url));
    return { texto: await readFile(arquivo, 'utf8'), versao };
  }

  /**
   * Importa um módulo escrito aqui como se estivesse publicado em `caminho` no site: os imports dele resolvem
   * contra o site e são baixados como os de qualquer outro módulo.
   */
  async importarGerado<T = Record<string, unknown>>(caminho: string, fonte: string): Promise<T> {
    const versao = await this.versao();
    const pasta = join(this.pastaCache, versao);
    const url = new URL(caminho, this.base).href;
    const filhos = await this.gravarModulo(url, pasta, fonte);
    await Promise.all(filhos.map((f) => this.baixarGrafo(f, pasta)));
    return (await import(pathToFileURL(this.arquivoDe(url, pasta)).href)) as T;
  }

  private arquivoDe(url: string, pasta: string): string {
    return join(pasta, 'site', new URL(url).pathname);
  }

  /** Uma versão publicada não muda, então um grafo baixado por inteiro vale para sempre. */
  private baixarGrafo(url: string, pasta: string): Promise<void> {
    const chave = `${pasta}|${url}`;
    let pendente = this.grafos.get(chave);
    if (!pendente) {
      pendente = this.baixarGrafoSemCache(url, pasta);
      this.grafos.set(chave, pendente);
      pendente.catch(() => this.grafos.delete(chave));
    }
    return pendente;
  }

  private async baixarGrafoSemCache(url: string, pasta: string): Promise<void> {
    const marca = join(pasta, 'grafos', encodeURIComponent(new URL(url).pathname));
    if (await existe(marca)) return;
    const vistos = new Set<string>();
    const fila = [url];
    while (fila.length) {
      const lote = fila.splice(0).filter((u) => !vistos.has(u));
      lote.forEach((u) => vistos.add(u));
      const filhos = await Promise.all(lote.map((u) => this.gravarModulo(u, pasta)));
      fila.push(...filhos.flat());
    }
    await gravar(marca, [...vistos].join('\n'));
  }

  private async gravarModulo(url: string, pasta: string, fonteDada?: string): Promise<string[]> {
    const fonte = fonteDada ?? (await this.texto(url));
    const arquivo = this.arquivoDe(url, pasta);
    const origem = new URL(this.base).origin;
    const filhos: string[] = [];
    // No navegador, `../shared/x.mjs` a partir da raiz do site para na raiz; no disco não para. Por isso cada
    // import é resolvido como o navegador faria e reescrito como caminho relativo dentro da pasta da versão.
    const reescrita = fonte.replace(IMPORTS, (trecho: string, estatico?: string, dinamico?: string) => {
      const especificador = (estatico ?? dinamico)!;
      const alvo = new URL(especificador, url);
      if (alvo.origin !== origem) return trecho;
      filhos.push(alvo.href);
      let rel = relative(dirname(arquivo), this.arquivoDe(alvo.href, pasta)).split('\\').join('/');
      if (!rel.startsWith('.')) rel = `./${rel}`;
      return trecho.replace(especificador, rel);
    });
    await gravar(arquivo, reescrita);
    return filhos;
  }

  private async texto(url: string): Promise<string> {
    const resposta = await this.fetch(url, { headers: { 'user-agent': 'pokeidle-mcp' } });
    if (!resposta.ok) throw new Error(`${resposta.status} ao baixar ${url}`);
    return resposta.text();
  }
}

async function gravar(arquivo: string, conteudo: string): Promise<void> {
  await mkdir(dirname(arquivo), { recursive: true });
  await writeFile(arquivo, conteudo);
}

async function existe(arquivo: string): Promise<boolean> {
  try {
    await access(arquivo);
    return true;
  } catch {
    return false;
  }
}
