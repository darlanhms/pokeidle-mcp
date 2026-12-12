import { randomBytes } from 'node:crypto';
import { access, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BRIDGE_FILE, DEFAULT_BRIDGE_PORT, deckDataDir } from '../src/core/deck.ts';

/**
 * Turns on the PokeIdle Deck's local bridge by creating its config file. The deck has no button for this on
 * purpose: only whoever runs this command on their own machine gets the bridge.
 */
const dir = deckDataDir();
const file = join(dir, BRIDGE_FILE);

try {
  await access(dir);
} catch {
  console.error(`PokeIdle Deck data folder not found: ${dir}\nOpen the deck once, or set POKEIDLE_DECK_DIR.`);
  process.exit(1);
}

try {
  await access(file);
  console.log(`The bridge is already enabled (${file}).`);
} catch {
  const config = { port: DEFAULT_BRIDGE_PORT, token: randomBytes(24).toString('hex') };
  await writeFile(file, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  console.log(`Bridge enabled: ${file}\nRestart the PokeIdle Deck and log in to the game; the local MCP will find it.`);
}
