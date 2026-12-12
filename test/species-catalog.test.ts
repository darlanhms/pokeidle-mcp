import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateCatalogModule } from '../src/core/species-catalog.ts';

const APP_JS = `
import { double } from '../shared/double.mjs';
import { t } from './i18n.mjs';
const estado = { especies: new Map(), especiePorNome: new Map() };
async function carregarCatalogoEspecies(onProgress) {
  const cr = await baixar('/assets/creatures.json', onProgress);
  for (const c of cr.creatures) {
    c.baseHp = double(c.baseHp);
    estado.especies.set(c.pokeId, c);
    estado.especiePorNome.set(c.name, c);
  }
  assentarValorDoCatalogo();
}
let estagiosDoCatalogo = null;
function assentarValorDoCatalogo() {}
function somethingElse() { document.body.innerHTML = ''; }
`;

test('cuts out only the catalog functions and the shared/ imports', () => {
  const source = generateCatalogModule(APP_JS);
  assert.match(source, /import \{ double \} from '\.\.\/shared\/double\.mjs';/);
  assert.doesNotMatch(source, /i18n/);
  assert.doesNotMatch(source, /somethingElse/);
  assert.match(source, /async function carregarCatalogoEspecies/);
  assert.match(source, /export async function build/);
});

test('the generated module runs the game function with the given reader', async () => {
  const source = generateCatalogModule(APP_JS).replace(/^import .*$/m, 'const double = (v) => v * 2;');
  const { build } = (await import(`data:text/javascript,${encodeURIComponent(source)}`)) as {
    build: (read: unknown) => Promise<{ especies: Map<number, { baseHp: number }> }>;
  };
  const state = await build(async (path: string) => {
    assert.equal(path, '/assets/creatures.json');
    return { ok: true, json: async () => ({ creatures: [{ pokeId: 1, name: 'Bulbasaur', baseHp: 45 }] }) };
  });
  assert.equal(state.especies.get(1)?.baseHp, 90);
});

test('fails clearly if the game renames the function', () => {
  assert.throws(() => generateCatalogModule('function other() {}'), /carregarCatalogoEspecies/);
});
