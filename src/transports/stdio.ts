#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from '../core/server.ts';

await createServer().connect(new StdioServerTransport());
