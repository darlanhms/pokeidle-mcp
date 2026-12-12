import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import pacote from '../../package.json' with { type: 'json' };
import { FERRAMENTAS, type Contexto, type Ferramenta } from './ferramentas.ts';
import { fonteDadosDoServidorPadrao, type FonteDadosDoServidor } from './dados-servidor.ts';
import { Especies } from './especies.ts';
import { ModulosDoJogo } from './modulos-jogo.ts';
import { Wiki } from './wiki.ts';

export function criarContexto(modulos = new ModulosDoJogo(), servidor: FonteDadosDoServidor = fonteDadosDoServidorPadrao()): Contexto {
  return { wiki: new Wiki(modulos, servidor), especies: new Especies(modulos, servidor) };
}

/** O servidor MCP sem transporte: stdio e HTTP só o conectam a um canal. */
export function criarServidor(ctx: Contexto = criarContexto()): McpServer {
  const servidor = new McpServer({ name: 'pokeidle', version: pacote.version });
  for (const f of FERRAMENTAS as Ferramenta[]) {
    servidor.registerTool(
      f.nome,
      { title: f.titulo, description: f.descricao, inputSchema: f.entrada, annotations: { readOnlyHint: true, openWorldHint: true } },
      async (args: Record<string, unknown>) => {
        try {
          const r = await f.executar(args as never, ctx);
          return { content: [{ type: 'text' as const, text: r.texto }], isError: r.erro ?? false };
        } catch (e) {
          return { content: [{ type: 'text' as const, text: `Falhou: ${e instanceof Error ? e.message : String(e)}` }], isError: true };
        }
      },
    );
  }
  return servidor;
}
