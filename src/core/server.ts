import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import pkg from '../../package.json' with { type: 'json' };
import { DeckBridge, DeckServerData, readBridgeConfig } from './deck.ts';
import { GameModules } from './game-modules.ts';
import { installNetworkGuard } from './game-site.ts';
import { Market } from './market.ts';
import { firstAvailable, repositoryTypeChart, ServerDataFile, type ServerDataSource } from './server-data.ts';
import { Species } from './species.ts';
import { TOOLS, type Tool, type ToolContext } from './tools.ts';
import { Wiki } from './wiki.ts';

export interface ContextOptions {
  modules?: GameModules;
  serverData?: ServerDataSource;
  /** The PokeIdle Deck on this machine; only the local transports pass it. */
  deck?: DeckBridge | null;
}

/**
 * Server rules come from, in order: a snapshot file given in `POKEIDLE_MCP_SERVER_DATA`, the PokeIdle Deck on this
 * machine (when given), and the type chart kept in the repository.
 */
export function defaultServerData(deck?: DeckBridge | null): ServerDataSource {
  const sources: ServerDataSource[] = [];
  if (process.env.POKEIDLE_MCP_SERVER_DATA) sources.push(new ServerDataFile(process.env.POKEIDLE_MCP_SERVER_DATA));
  if (deck) sources.push(new DeckServerData(deck));
  sources.push(repositoryTypeChart);
  return firstAvailable(...sources);
}

export function createContext({ modules = new GameModules(), deck, serverData = defaultServerData(deck) }: ContextOptions = {}): ToolContext {
  installNetworkGuard();
  const species = new Species(modules, serverData);
  return { wiki: new Wiki(modules, serverData), species, market: deck ? new Market(deck, species) : undefined };
}

/** For the local transports: the deck bridge, when the user enabled it on this machine. */
export async function localDeck(): Promise<DeckBridge | null> {
  const config = await readBridgeConfig();
  return config ? new DeckBridge(config) : null;
}

/** The MCP server without a transport: stdio, HTTP and Lambda only attach it to a channel. */
export function createServer(ctx: ToolContext = createContext()): McpServer {
  const server = new McpServer({ name: 'pokeidle', version: pkg.version });
  for (const tool of TOOLS as Tool[]) {
    if (tool.needsDeck && !ctx.market) continue;
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.input,
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
      },
      async (args: Record<string, unknown>) => {
        try {
          const result = await tool.run(args as never, ctx);
          return { content: [{ type: 'text' as const, text: result.text }], isError: result.isError ?? false };
        } catch (e) {
          return { content: [{ type: 'text' as const, text: `Failed: ${e instanceof Error ? e.message : String(e)}` }], isError: true };
        }
      },
    );
  }
  return server;
}
