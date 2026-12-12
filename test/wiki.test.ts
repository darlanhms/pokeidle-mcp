import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fatiar } from '../src/core/wiki.ts';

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
