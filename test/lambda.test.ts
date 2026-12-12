import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LambdaFunctionURLEvent, LambdaFunctionURLResult, ScheduledEvent } from 'aws-lambda';

type Resposta = Exclude<LambdaFunctionURLResult, string>;
import type { Contexto } from '../src/core/ferramentas.ts';
import { criarHandler } from '../src/transports/lambda.ts';

const TOKEN = 'abcdefghijklmnop1234';
let aquecimentos = 0;
const ctx = {
  wiki: {
    carregar: async () => {
      aquecimentos++;
      return { versao: '9.9.9', idioma: 'pt', dadosDoServidor: null, capitulos: [{ id: 'pvp', titulo: 'PvP', grupo: 'Luta', texto: 'x', incompleto: false }] };
    },
  },
  especies: { buscar: async () => ({ versao: '9.9.9', total: 0, fichas: [] }) },
} as unknown as Contexto;
const handler = criarHandler(TOKEN, ctx);

function pedido(caminho: string, corpo: unknown, metodo = 'POST'): LambdaFunctionURLEvent {
  return {
    rawPath: caminho,
    body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
    isBase64Encoded: false,
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    requestContext: { domainName: 'x.lambda-url.us-east-2.on.aws', http: { method: metodo } },
  } as unknown as LambdaFunctionURLEvent;
}

const chamar = async (e: LambdaFunctionURLEvent) => (await handler(e)) as Resposta;

test('com o token no caminho, responde MCP', async () => {
  const r = await chamar(pedido(`/mcp/${TOKEN}`, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'wiki_capitulos', arguments: {} } }));
  assert.equal(r.statusCode, 200);
  assert.match(JSON.parse(r.body!).result.content[0].text, /- pvp: PvP/);
});

test('sem o token, ou com outro, é 404 sem chegar no MCP', async () => {
  assert.equal((await chamar(pedido('/mcp', {}))).statusCode, 404);
  assert.equal((await chamar(pedido('/mcp/outro-token-qualquer', {}))).statusCode, 404);
  assert.equal((await chamar(pedido('/', {}))).statusCode, 404);
});

test('só POST e JSON válido', async () => {
  assert.equal((await chamar(pedido(`/mcp/${TOKEN}`, '', 'GET'))).statusCode, 405);
  assert.equal((await chamar(pedido(`/mcp/${TOKEN}`, '{'))).statusCode, 400);
});

test('o agendamento só aquece, sem HTTP', async () => {
  const antes = aquecimentos;
  assert.equal(await handler({ source: 'aws.events' } as ScheduledEvent), undefined);
  assert.equal(aquecimentos, antes + 1);
});

test('token curto demais é recusado na subida', () => {
  assert.throws(() => criarHandler('curto', ctx), /16 caracteres/);
});
