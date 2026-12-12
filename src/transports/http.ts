#!/usr/bin/env node
import { createServer as createHttpServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createContext, createServer } from '../core/server.ts';
import type { ToolContext } from '../core/tools.ts';

const MAX_BODY_BYTES = 1024 * 1024;

export interface HttpOptions {
  port: number;
  host: string;
  ctx?: ToolContext;
  /** Host header values accepted besides localhost, for when a tunnel or public proxy points here. */
  allowedHosts?: string[];
}

/**
 * MCP over Streamable HTTP without sessions: every POST to /mcp gets its own server and transport, and only the
 * caches (catalog, wiki) are shared. Any remote client works without the server keeping state between requests.
 */
export function startHttp({ port, host, ctx = createContext(), allowedHosts = [] }: HttpOptions): Promise<Server> {
  const isLocal = host === '127.0.0.1' || host === 'localhost' || host === '::1';
  let boundPort = port;
  const http = createHttpServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (path === '/' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end('pokeidle-mcp: the MCP endpoint is /mcp\n');
      return;
    }
    if (path !== '/mcp') {
      res.writeHead(404).end();
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { allow: 'POST' }).end();
      return;
    }
    let body: unknown;
    try {
      body = JSON.parse(await readBody(req));
    } catch (e) {
      res.writeHead(400, { 'content-type': 'application/json' }).end(
        JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: e instanceof Error ? e.message : 'Invalid JSON' } }),
      );
      return;
    }
    const server = createServer(ctx);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
      // Bound to the local machine only: a web page open in the browser must not reach it through DNS rebinding.
      ...(isLocal ? { enableDnsRebindingProtection: true, allowedHosts: [`127.0.0.1:${boundPort}`, `localhost:${boundPort}`, ...allowedHosts] } : {}),
    });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e) {
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'application/json' }).end(
          JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: e instanceof Error ? e.message : 'Internal error' } }),
        );
      }
    }
  });
  return new Promise((resolve, reject) => {
    http.once('error', reject);
    http.listen(port, host, () => {
      boundPort = (http.address() as AddressInfo).port;
      resolve(http);
    });
  });
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

if (import.meta.main) {
  const port = Number(process.env.PORT) || 3333;
  const host = process.env.HOST ?? '127.0.0.1';
  const allowedHosts = (process.env.POKEIDLE_MCP_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean);
  const ctx = createContext();
  await startHttp({ port, host, allowedHosts, ctx });
  console.log(`pokeidle-mcp listening on http://${host}:${port}/mcp`);
  // Downloading the game and building the catalog takes a few seconds; doing it at startup spares the first client.
  const startedAt = Date.now();
  Promise.all([ctx.wiki.load('pt'), ctx.species.search({ limit: 1 })]).then(
    () => console.log(`game data ready in ${Date.now() - startedAt} ms`),
    (e: unknown) => console.error('failed to preload game data:', e),
  );
}
