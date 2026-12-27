#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { enableBridge } from '../core/deck.ts';
import { createContext, createServer, localDeck } from '../core/server.ts';

// Set by the Claude Desktop extension from its "Connect to the PokeIdle Deck" option.
if (process.env.POKEIDLE_MCP_CONNECT_DECK === 'true') {
  const result = await enableBridge().catch(() => 'failed');
  if (result === 'enabled') console.error('pokeidle-mcp: PokeIdle Deck bridge enabled; restart the deck to share the game rules.');
}

const ctx = createContext({ deck: await localDeck() });
await createServer(ctx).connect(new StdioServerTransport());
