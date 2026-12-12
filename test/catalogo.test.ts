import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gerarModuloDoCatalogo } from '../src/core/catalogo.ts';

const APP_JS = `
import { dobrar } from '../shared/dobrar.mjs';
import { t } from './i18n.mjs';
const estado = { especies: new Map(), especiePorNome: new Map() };
async function carregarCatalogoEspecies(aoProgredir) {
  const cr = await baixar('/assets/creatures.json', aoProgredir);
  for (const c of cr.creatures) {
    c.baseHp = dobrar(c.baseHp);
    estado.especies.set(c.pokeId, c);
    estado.especiePorNome.set(c.name, c);
  }
  assentarValorDoCatalogo();
}
let estagiosDoCatalogo = null;
function assentarValorDoCatalogo() {}
function outraCoisa() { document.body.innerHTML = ''; }
`;

test('recorta as funções do catálogo e só os imports de shared/', () => {
  const fonte = gerarModuloDoCatalogo(APP_JS);
  assert.match(fonte, /import \{ dobrar \} from '\.\.\/shared\/dobrar\.mjs';/);
  assert.doesNotMatch(fonte, /i18n/);
  assert.doesNotMatch(fonte, /outraCoisa/);
  assert.match(fonte, /async function carregarCatalogoEspecies/);
  assert.match(fonte, /export async function montar/);
});

test('o módulo gerado roda a função do jogo com o fetch dado', async () => {
  const fonte = gerarModuloDoCatalogo(APP_JS).replace(/^import .*$/m, 'const dobrar = (v) => v * 2;');
  const url = `data:text/javascript,${encodeURIComponent(fonte)}`;
  const { montar } = (await import(url)) as { montar: (f: unknown) => Promise<{ especies: Map<number, { baseHp: number }> }> };
  const estado = await montar(async (caminho: string) => {
    assert.equal(caminho, '/assets/creatures.json');
    return { ok: true, json: async () => ({ creatures: [{ pokeId: 1, name: 'Bulbasaur', baseHp: 45 }] }) };
  });
  assert.equal(estado.especies.get(1)?.baseHp, 90);
});

test('avisa com clareza se o jogo renomear a função', () => {
  assert.throws(() => gerarModuloDoCatalogo('function outra() {}'), /carregarCatalogoEspecies/);
});
