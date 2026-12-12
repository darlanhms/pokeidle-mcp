import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { ModulosDoJogo } from '../src/core/modulos-jogo.ts';

const SITE: Record<string, string> = {
  '/app': '<script src="app.js?v=9.9.1"></script>',
  '/raiz.mjs': "import { a } from '../shared/a.mjs';\nimport { b } from './b.mjs';\nexport const total = a + b;",
  '/b.mjs': 'export const b = 2;',
  '/shared/a.mjs': "export { c as a } from './c.mjs';",
  '/shared/c.mjs': 'export const c = 40;',
  '/dados.json': '{"ok":true}',
};

const pastas: string[] = [];
after(() => Promise.all(pastas.map((p) => rm(p, { recursive: true, force: true }))));

function siteFalso() {
  const pedidos: string[] = [];
  const fetchFalso = (async (entrada: string | URL) => {
    const caminho = new URL(entrada).pathname;
    pedidos.push(caminho);
    const corpo = SITE[caminho];
    return new Response(corpo ?? 'não achei', { status: corpo === undefined ? 404 : 200 });
  }) as typeof fetch;
  return { pedidos, fetch: fetchFalso };
}

async function novaPasta() {
  const p = await mkdtemp(join(tmpdir(), 'pokeidle-mcp-'));
  pastas.push(p);
  return p;
}

test('importa um módulo cujo import sobe acima da raiz do site, como o navegador resolveria', async () => {
  const site = siteFalso();
  const modulos = new ModulosDoJogo({ base: 'https://jogo.test/', pastaCache: await novaPasta(), fetch: site.fetch });
  const { modulo, versao } = await modulos.importar<{ total: number }>('raiz.mjs');
  assert.equal(versao, '9.9.1');
  assert.equal(modulo.total, 42);
});

test('uma versão já baixada não é baixada de novo, nem por outra instância', async () => {
  const pasta = await novaPasta();
  const primeiro = siteFalso();
  await new ModulosDoJogo({ base: 'https://jogo.test/', pastaCache: pasta, fetch: primeiro.fetch }).importar('raiz.mjs');
  const segundo = siteFalso();
  await new ModulosDoJogo({ base: 'https://jogo.test/', pastaCache: pasta, fetch: segundo.fetch }).importar('raiz.mjs');
  assert.deepEqual(segundo.pedidos, ['/app']);
});

test('a versão do jogo é relida só depois da validade', async () => {
  const site = siteFalso();
  let agora = 0;
  const modulos = new ModulosDoJogo({ base: 'https://jogo.test/', pastaCache: await novaPasta(), fetch: site.fetch, validadeVersaoMs: 1000, agora: () => agora });
  await modulos.versao();
  agora = 999;
  await modulos.versao();
  agora = 1000;
  await modulos.versao();
  assert.equal(site.pedidos.filter((p) => p === '/app').length, 2);
});

test('json baixa uma vez por versão', async () => {
  const site = siteFalso();
  const modulos = new ModulosDoJogo({ base: 'https://jogo.test/', pastaCache: await novaPasta(), fetch: site.fetch });
  assert.deepEqual((await modulos.json('dados.json')).dados, { ok: true });
  await modulos.json('dados.json');
  assert.equal(site.pedidos.filter((p) => p === '/dados.json').length, 1);
});

test('módulo que falta vira erro com a URL', async () => {
  const site = siteFalso();
  const modulos = new ModulosDoJogo({ base: 'https://jogo.test/', pastaCache: await novaPasta(), fetch: site.fetch });
  await assert.rejects(modulos.importar('nao-existe.mjs'), /404 ao baixar https:\/\/jogo\.test\/nao-existe\.mjs/);
});
