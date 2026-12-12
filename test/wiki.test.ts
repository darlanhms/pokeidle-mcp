import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fatiar, marcarLacunas } from '../src/core/wiki.ts';

const modulo = {
  CAPITULOS: [
    { id: 'inicio', grupo: 'basico' },
    { id: 'pvp', grupo: 'luta' },
    { id: 'passivas', grupo: 'luta' },
  ],
  tituloDoCapitulo: (id: string) => ({ inicio: 'Primeiros passos', pvp: 'PvP Ranqueado', passivas: 'Passivas' })[id]!,
  tituloDoGrupo: (g: string) => ({ basico: 'O básico', luta: 'Luta' })[g]!,
};

const texto = [
  '# O básico',
  '',
  '## Primeiros passos',
  '',
  'Comece pela rota 1.',
  '',
  '# Luta',
  '',
  '## PvP Ranqueado',
  '',
  'Até **5 pokemon**.',
  '',
  '### O tabuleiro',
  '',
  '30 casas.',
  '',
  '## Passivas',
  '',
  'Cada espécie tem uma.',
].join('\n');

test('recorta cada capítulo pelo título, sem levar o cabeçalho do grupo seguinte', () => {
  const caps = fatiar(modulo, 'pt', texto);
  assert.deepEqual(caps.map((c) => c.id), ['inicio', 'pvp', 'passivas']);
  assert.equal(caps[0].texto, 'Comece pela rota 1.');
  assert.equal(caps[1].texto, 'Até **5 pokemon**.\n\n### O tabuleiro\n\n30 casas.');
  assert.equal(caps[1].grupo, 'Luta');
  assert.equal(caps[2].texto, 'Cada espécie tem uma.');
});

test('falha alto se a wiki mudar de formato e um capítulo sumir do texto', () => {
  assert.throws(() => fatiar(modulo, 'pt', texto.replace('## Passivas', '## Outra coisa')), /passivas/);
});

const capTipos = {
  id: 'tipos',
  titulo: 'Tipos',
  grupo: 'Luta',
  incompleto: false,
  texto: 'Na hunt é ×undefined.\n\n### A tabela completa\n\n| NOR | FOG |\n| --- | --- |\n\n### Depois\n\nFim.',
};

test('sem dados do servidor, troca undefined por ? e esconde a tabela de tipos vazia', () => {
  const c = marcarLacunas(capTipos, null);
  assert.equal(c.incompleto, true);
  assert.match(c.texto, /^> /);
  assert.match(c.texto, /Na hunt é ×\?\./);
  assert.doesNotMatch(c.texto, /\| NOR/);
  assert.match(c.texto, /### Depois\n\nFim\./);
});

test('com a tabela de tipos do servidor, a tabela fica', () => {
  const dados = { origem: 'teste', em: 1, valores: { tabelaTipos: { FIRE: { GRASS: 2 } } } };
  const c = marcarLacunas({ ...capTipos, texto: capTipos.texto.replace('undefined', '1,5') }, dados);
  assert.equal(c.incompleto, false);
  assert.match(c.texto, /\| NOR/);
});

test('capítulo sem lacunas sai igual', () => {
  const c = { id: 'pvp', titulo: 'PvP', grupo: 'Luta', incompleto: false, texto: 'Até 5 pokemon.' };
  assert.equal(marcarLacunas(c, null), c);
});
