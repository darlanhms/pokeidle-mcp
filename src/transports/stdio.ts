#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { criarServidor } from '../core/servidor.ts';

await criarServidor().connect(new StdioServerTransport());
