import { readFile } from 'node:fs/promises';

/**
 * Parte das regras não está no código público: o servidor só manda depois do login (tabela de tipos, chance de
 * shiny, tamanho da equipe, preços da gema…). Uma fonte dessas, quando existe, completa a wiki e as fichas.
 */
export interface DadosDoServidor {
  origem: string;
  /** Quando foram lidos, em ms desde 1970. */
  em: number;
  valores: Record<string, unknown> & { tabelaTipos?: Record<string, Record<string, number>> };
}

export interface FonteDadosDoServidor {
  obter(): Promise<DadosDoServidor | null>;
}

export const semDadosDoServidor: FonteDadosDoServidor = { obter: async () => null };

/** Um retrato salvo em JSON (`{ em, valores }`), por exemplo exportado pelo deck. */
export class ArquivoDeDadosDoServidor implements FonteDadosDoServidor {
  private readonly caminho: string;

  constructor(caminho: string) {
    this.caminho = caminho;
  }

  async obter(): Promise<DadosDoServidor | null> {
    try {
      const bruto = JSON.parse(await readFile(this.caminho, 'utf8')) as { em?: number; valores?: DadosDoServidor['valores'] };
      if (!bruto.valores) return null;
      return { origem: `arquivo ${this.caminho}`, em: Number(bruto.em) || 0, valores: bruto.valores };
    } catch {
      return null;
    }
  }
}

export function fonteDadosDoServidorPadrao(): FonteDadosDoServidor {
  const caminho = process.env.POKEIDLE_MCP_DADOS_SERVIDOR;
  return caminho ? new ArquivoDeDadosDoServidor(caminho) : semDadosDoServidor;
}

export const AVISO_SEM_SERVIDOR =
  'Os valores marcados com "?" vêm do servidor do jogo e só chegam com uma conta logada; esta consulta foi feita sem.';
