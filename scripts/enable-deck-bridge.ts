import { join } from 'node:path';
import { BRIDGE_FILE, deckDataDir, enableBridge } from '../src/core/deck.ts';

const dir = deckDataDir();
const result = await enableBridge(dir);
if (result === 'deck-not-installed') {
  console.error(`PokeIdle Deck data folder not found: ${dir}\nOpen the deck once, or set POKEIDLE_DECK_DIR.`);
  process.exit(1);
}
console.log(
  result === 'enabled'
    ? `Bridge enabled: ${join(dir, BRIDGE_FILE)}\nRestart the PokeIdle Deck and log in to the game; the local MCP will find it.`
    : `The bridge is already enabled (${join(dir, BRIDGE_FILE)}).`,
);
