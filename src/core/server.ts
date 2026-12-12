import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import pkg from '../../package.json' with { type: 'json' };
import { GameModules } from './game-modules.ts';
import { installNetworkGuard } from './game-site.ts';
import { DeckBridge, DeckServerData, readBridgeConfig } from './deck.ts';
import { firstAvailable, repositoryTypeChart, ServerDataFile, type ServerDataSource } from './server-data.ts';
import { Species } from './species.ts';
import { TOOLS, type Tool, type ToolContext } from './tools.ts';
import { Wiki } from './wiki.ts';

/**
 * Server rules come from, in order: a snapshot file given in `POKEIDLE_MCP_SERVER_DATA`, the PokeIdle Deck on this
 * machine (only when its bridge file exists), and the type chart kept in the repository.
 */
export async function defaultServerData(): Promise<ServerDataSource> {
  const sources: ServerDataSource[] = [];
  if (process.env.POKEIDLE_MCP_SERVER_DATA) sources.push(new ServerDataFile(process.env.POKEIDLE_MCP_SERVER_DATA));
  const bridge = await readBridgeConfig();
  if (bridge) sources.push(new DeckServerData(new DeckBridge(bridge)));
  sources.push(repositoryTypeChart);
  return firstAvailable(...sources);
}

export function createContext(modules = new GameModules(), serverData: ServerDataSource = lazy(defaultServerData)): ToolContext {
  installNetworkGuard();
  return { wiki: new Wiki(modules, serverData), species: new Species(modules, serverData) };
}

function lazy(build: () => Promise<ServerDataSource>): ServerDataSource {
  let source: Promise<ServerDataSource> | null = null;
  return { get: async () => (await (source ??= build())).get() };
}

/** The MCP server without a transport: stdio, HTTP and Lambda only attach it to a channel. */
export function createServer(ctx: ToolContext = createContext()): McpServer {
  const server = new McpServer({ name: 'pokeidle', version: pkg.version });
  for (const tool of TOOLS as Tool[]) {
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
