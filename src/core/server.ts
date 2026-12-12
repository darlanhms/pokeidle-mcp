import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import pkg from '../../package.json' with { type: 'json' };
import { GameModules } from './game-modules.ts';
import { installNetworkGuard } from './game-site.ts';
import { defaultServerDataSource, type ServerDataSource } from './server-data.ts';
import { Species } from './species.ts';
import { TOOLS, type Tool, type ToolContext } from './tools.ts';
import { Wiki } from './wiki.ts';

export function createContext(modules = new GameModules(), serverData: ServerDataSource = defaultServerDataSource()): ToolContext {
  installNetworkGuard();
  return { wiki: new Wiki(modules, serverData), species: new Species(modules, serverData) };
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
