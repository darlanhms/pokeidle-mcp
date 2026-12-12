import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { LambdaFunctionURLEvent, LambdaFunctionURLResult, ScheduledEvent } from 'aws-lambda';
import type { Contexto } from '../core/ferramentas.ts';
import { criarContexto, criarServidor } from '../core/servidor.ts';

const LIMITE_CORPO = 1024 * 1024;

/**
 * Só `/mcp/<token>` responde. A Function URL é pública e os clientes remotos (claude.ai, ChatGPT) não mandam
 * cabeçalho de autenticação próprio; com o token no caminho, quem não tem o link inteiro recebe 404 e nada
 * mais é executado.
 */
export function criarHandler(token: string, ctx: Contexto = criarContexto()) {
  if (token.length < 16) throw new Error('POKEIDLE_MCP_TOKEN precisa de pelo menos 16 caracteres');
  const caminhoMcp = `/mcp/${token}`;

  const aquecer = () => Promise.all([ctx.wiki.carregar('pt'), ctx.especies.buscar({ limite: 1 })]);

  return async (evento: LambdaFunctionURLEvent | ScheduledEvent): Promise<LambdaFunctionURLResult | void> => {
    // O agendamento de aquecimento chama direto, sem HTTP: deixa catálogo e wiki prontos no /tmp e na memória.
    if ('source' in evento && evento.source === 'aws.events') {
      await aquecer();
      return;
    }
    const pedido = evento as LambdaFunctionURLEvent;
    if (pedido.rawPath !== caminhoMcp) return { statusCode: 404 };
    if (pedido.requestContext.http.method !== 'POST') return { statusCode: 405, headers: { allow: 'POST' } };

    const corpoTexto = pedido.body ? (pedido.isBase64Encoded ? Buffer.from(pedido.body, 'base64').toString('utf8') : pedido.body) : '';
    if (corpoTexto.length > LIMITE_CORPO) return { statusCode: 413 };
    let corpo: unknown;
    try {
      corpo = JSON.parse(corpoTexto);
    } catch {
      return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } });
    }

    const servidor = criarServidor(ctx);
    const transporte = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    try {
      await servidor.connect(transporte);
      const resposta = await transporte.handleRequest(
        new Request(`https://${pedido.requestContext.domainName}${pedido.rawPath}`, {
          method: 'POST',
          headers: new Headers(Object.entries(pedido.headers ?? {}).filter((par): par is [string, string] => par[1] !== undefined)),
          body: corpoTexto,
        }),
        { parsedBody: corpo },
      );
      return {
        statusCode: resposta.status,
        headers: Object.fromEntries(resposta.headers.entries()),
        body: await resposta.text(),
      };
    } finally {
      await transporte.close();
      await servidor.close();
    }
  };
}

function json(statusCode: number, corpo: unknown): LambdaFunctionURLResult {
  return { statusCode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) };
}

let handlerPronto: ReturnType<typeof criarHandler> | null = null;

export const handler = (evento: LambdaFunctionURLEvent | ScheduledEvent) => {
  handlerPronto ??= criarHandler(process.env.POKEIDLE_MCP_TOKEN ?? '');
  return handlerPronto(evento);
};
