#!/usr/bin/env node
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { criarContexto, criarServidor } from '../core/servidor.ts';
import type { Contexto } from '../core/ferramentas.ts';

const LIMITE_CORPO = 1024 * 1024;

export interface OpcoesHttp {
  porta: number;
  host: string;
  ctx?: Contexto;
  /** Valores de Host aceitos além de localhost, para quando um túnel ou proxy público aponta para cá. */
  hostsPermitidos?: string[];
}

/**
 * MCP por Streamable HTTP, sem sessão: cada POST em /mcp ganha um servidor e um transporte próprios, e só os
 * caches (catálogo, wiki) são compartilhados. Assim qualquer cliente remoto (claude.ai, ChatGPT…) funciona sem
 * o servidor guardar estado entre pedidos, e dá para rodar várias cópias atrás de um balanceador.
 */
export function iniciarHttp({ porta, host, ctx = criarContexto(), hostsPermitidos = [] }: OpcoesHttp): Promise<Server> {
  const local = host === '127.0.0.1' || host === 'localhost' || host === '::1';
  let portaReal = porta;
  const http = createServer(async (req, res) => {
    const caminho = new URL(req.url ?? '/', 'http://x').pathname;
    if (caminho === '/' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end('pokeidle-mcp: o endpoint MCP é /mcp\n');
      return;
    }
    if (caminho !== '/mcp') {
      res.writeHead(404).end();
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { allow: 'POST' }).end();
      return;
    }
    let corpo: unknown;
    try {
      corpo = JSON.parse(await lerCorpo(req));
    } catch (e) {
      res.writeHead(400, { 'content-type': 'application/json' }).end(
        JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: e instanceof Error ? e.message : 'JSON inválido' } }),
      );
      return;
    }
    const servidor = criarServidor(ctx);
    const transporte = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
      // Rodando só na máquina, uma página aberta no navegador não pode usar DNS rebinding para chegar aqui.
      ...(local
        ? { enableDnsRebindingProtection: true, allowedHosts: [`127.0.0.1:${portaReal}`, `localhost:${portaReal}`, ...hostsPermitidos] }
        : {}),
    });
    res.on('close', () => {
      void transporte.close();
      void servidor.close();
    });
    try {
      await servidor.connect(transporte);
      await transporte.handleRequest(req, res, corpo);
    } catch (e) {
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'application/json' }).end(
          JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: e instanceof Error ? e.message : 'erro interno' } }),
        );
      }
    }
  });
  return new Promise((resolve, reject) => {
    http.once('error', reject);
    http.listen(porta, host, () => {
      portaReal = (http.address() as AddressInfo).port;
      resolve(http);
    });
  });
}

function lerCorpo(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let tamanho = 0;
    const partes: Buffer[] = [];
    req.on('data', (p: Buffer) => {
      tamanho += p.length;
      if (tamanho > LIMITE_CORPO) {
        reject(new Error('Pedido grande demais'));
        req.destroy();
        return;
      }
      partes.push(p);
    });
    req.on('end', () => resolve(Buffer.concat(partes).toString('utf8')));
    req.on('error', reject);
  });
}

if (import.meta.main) {
  const porta = Number(process.env.PORT) || 3333;
  const host = process.env.HOST ?? '127.0.0.1';
  const hostsPermitidos = (process.env.POKEIDLE_MCP_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean);
  const ctx = criarContexto();
  await iniciarHttp({ porta, host, hostsPermitidos, ctx });
  console.log(`pokeidle-mcp ouvindo em http://${host}:${porta}/mcp`);
  // Baixar o jogo e montar o catálogo leva alguns segundos; feito já na subida, o primeiro cliente não espera.
  const inicio = Date.now();
  Promise.all([ctx.wiki.carregar('pt'), ctx.especies.buscar({ limite: 1 })]).then(
    () => console.log(`dados do jogo prontos em ${Date.now() - inicio} ms`),
    (e: unknown) => console.error('falha ao pré-carregar os dados do jogo:', e),
  );
}
