import { readFile, writeFile } from 'node:fs/promises';
import { DeckBridge, readBridgeConfig } from '../src/core/deck.ts';
import { GameModules } from '../src/core/game-modules.ts';

/**
 * Copies the type chart from the game (through the PokeIdle Deck on this machine) into data/type-chart.json.
 * Only the chart is written: it is the same for every player and holds nothing about the account.
 */
type Chart = Record<string, Record<string, number>>;

const target = new URL('../data/type-chart.json', import.meta.url);

const bridge = await readBridgeConfig();
if (!bridge) {
  console.error('The deck bridge is not enabled. Run `npm run enable-deck-bridge` first.');
  process.exit(1);
}

const snapshot = await new DeckBridge(bridge).get<{ values: { tabelaTipos?: Chart } }>('/server-data');
const chart = snapshot.values.tabelaTipos;
if (!chart || !Object.keys(chart).length) {
  console.error('The deck has no type chart yet: log in to the game in the deck and try again.');
  process.exit(1);
}

const sorted: Chart = Object.fromEntries(
  Object.keys(chart).sort().map((attack) => [attack, Object.fromEntries(Object.entries(chart[attack]).sort(([a], [b]) => a.localeCompare(b)))]),
);
const previous = JSON.parse(await readFile(target, 'utf8')) as { tabelaTipos: Chart | null };
if (JSON.stringify(previous.tabelaTipos) === JSON.stringify(sorted)) {
  console.log('The type chart in data/type-chart.json is already up to date.');
  process.exit(0);
}

const gameVersion = await new GameModules().version();
const file = { exportedAt: new Date().toISOString().slice(0, 10), gameVersion, tabelaTipos: sorted };
await writeFile(target, `${JSON.stringify(file, null, 2)}\n`);
console.log(`data/type-chart.json updated (game ${gameVersion}). Review the diff and commit it.`);
