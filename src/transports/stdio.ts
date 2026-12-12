#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createContext, createServer, localDeck } from '../core/server.ts';

const ctx = createContext({ deck: await localDeck() });
await createServer(ctx).connect(new StdioServerTransport());
