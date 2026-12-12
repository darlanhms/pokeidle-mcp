import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { LambdaFunctionURLEvent, LambdaFunctionURLResult, ScheduledEvent } from 'aws-lambda';
import { createContext, createServer } from '../core/server.ts';
import type { ToolContext } from '../core/tools.ts';

const MAX_BODY_BYTES = 1024 * 1024;

/**
 * Only `/mcp/<key>` answers, for each accepted key. Remote clients (claude.ai, ChatGPT) cannot send an auth header
 * of their own, so the key travels in the path. There is a private key and a public one published in the README;
 * if the public URL gets abused, rotating that key retires it without touching the private one. Any other path is a
 * 404 and nothing else runs. Nothing from the request is logged.
 */
export function createHandler(keys: string[], ctx: ToolContext = createContext()) {
  const accepted = keys.filter(Boolean);
  if (!accepted.length) throw new Error('At least one access key is required');
  for (const key of accepted) if (key.length < 16) throw new Error('Access keys must have at least 16 characters');
  const mcpPaths = new Set(accepted.map((key) => `/mcp/${key}`));

  const warmUp = () => Promise.all([ctx.wiki.load('pt'), ctx.species.search({ limit: 1 })]);

  return async (event: LambdaFunctionURLEvent | ScheduledEvent): Promise<LambdaFunctionURLResult | void> => {
    // The warm-up schedule invokes directly, without HTTP: it keeps the catalog and wiki ready in /tmp and memory.
    if ('source' in event && event.source === 'aws.events') {
      await warmUp();
      return;
    }
    const request = event as LambdaFunctionURLEvent;
    if (!mcpPaths.has(request.rawPath)) return { statusCode: 404 };
    if (request.requestContext.http.method !== 'POST') return { statusCode: 405, headers: { allow: 'POST' } };

    const rawBody = request.body ? (request.isBase64Encoded ? Buffer.from(request.body, 'base64').toString('utf8') : request.body) : '';
    if (rawBody.length > MAX_BODY_BYTES) return { statusCode: 413 };
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } });
    }

    const server = createServer(ctx);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    try {
      await server.connect(transport);
      const response = await transport.handleRequest(
        new Request(`https://${request.requestContext.domainName}${request.rawPath}`, {
          method: 'POST',
          headers: new Headers(Object.entries(request.headers ?? {}).filter((pair): pair is [string, string] => pair[1] !== undefined)),
          body: rawBody,
        }),
        { parsedBody: body },
      );
      return { statusCode: response.status, headers: Object.fromEntries(response.headers.entries()), body: await response.text() };
    } finally {
      await transport.close();
      await server.close();
    }
  };
}

function json(statusCode: number, body: unknown): LambdaFunctionURLResult {
  return { statusCode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}

let ready: ReturnType<typeof createHandler> | null = null;

export const handler = (event: LambdaFunctionURLEvent | ScheduledEvent) => {
  ready ??= createHandler([process.env.POKEIDLE_MCP_TOKEN ?? '', process.env.POKEIDLE_MCP_PUBLIC_KEY ?? '']);
  return ready(event);
};
