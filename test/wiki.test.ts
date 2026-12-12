import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markGaps, splitChapters } from '../src/core/wiki.ts';

const pokepedia = {
  CAPITULOS: [
    { id: 'inicio', grupo: 'basico' },
    { id: 'pvp', grupo: 'luta' },
    { id: 'passivas', grupo: 'luta' },
  ],
  tituloDoCapitulo: (id: string) => ({ inicio: 'Primeiros passos', pvp: 'PvP Ranqueado', passivas: 'Passivas' })[id]!,
  tituloDoGrupo: (g: string) => ({ basico: 'O básico', luta: 'Luta' })[g]!,
};

const wikiText = [
  '# O básico', '', '## Primeiros passos', '', 'Comece pela rota 1.', '',
  '# Luta', '', '## PvP Ranqueado', '', 'Até **5 pokemon**.', '', '### O tabuleiro', '', '30 casas.', '',
  '## Passivas', '', 'Cada espécie tem uma.',
].join('\n');

test('cuts each chapter at its title, without taking the next group header', () => {
  const chapters = splitChapters(pokepedia, 'pt', wikiText);
  assert.deepEqual(chapters.map((c) => c.id), ['inicio', 'pvp', 'passivas']);
  assert.equal(chapters[0].text, 'Comece pela rota 1.');
  assert.equal(chapters[1].text, 'Até **5 pokemon**.\n\n### O tabuleiro\n\n30 casas.');
  assert.equal(chapters[1].group, 'Luta');
  assert.equal(chapters[2].text, 'Cada espécie tem uma.');
});

test('fails loudly if the wiki changes format and a chapter disappears from the text', () => {
  assert.throws(() => splitChapters(pokepedia, 'pt', wikiText.replace('## Passivas', '## Outra coisa')), /passivas/);
});

const typesChapter = {
  id: 'tipos',
  title: 'Tipos',
  group: 'Luta',
  incomplete: false,
  text: 'Na hunt é ×undefined.\n\n### A tabela completa\n\n| NOR | FOG |\n| --- | --- |\n\n### Depois\n\nFim.',
};

test('without server data, undefined becomes ? and the empty type chart is hidden', () => {
  const c = markGaps(typesChapter, null);
  assert.equal(c.incomplete, true);
  assert.match(c.text, /^> /);
  assert.match(c.text, /Na hunt é ×\?\./);
  assert.doesNotMatch(c.text, /\| NOR/);
  assert.match(c.text, /### Depois\n\nFim\./);
});

test('with the server type chart, the chart stays', () => {
  const data = { origin: 'test', at: 1, values: { tabelaTipos: { FIRE: { GRASS: 2 } } } };
  const c = markGaps({ ...typesChapter, text: typesChapter.text.replace('undefined', '1,5') }, data);
  assert.equal(c.incomplete, false);
  assert.match(c.text, /\| NOR/);
});

test('a chapter without gaps comes out unchanged', () => {
  const c = { id: 'pvp', title: 'PvP', group: 'Luta', incomplete: false, text: 'Até 5 pokemon.' };
  assert.equal(markGaps(c, null), c);
});
