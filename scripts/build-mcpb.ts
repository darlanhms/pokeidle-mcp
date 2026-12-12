import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import pkg from '../package.json' with { type: 'json' };

/**
 * Builds the Claude Desktop extension (dist/pokeidle-mcp.mcpb): the stdio server bundled into one JavaScript file,
 * which Claude Desktop runs with its own Node, so users install nothing else. It also wraps it in a Claude plugin
 * (dist/pokeidle-mcp-plugin.zip), because newer Claude Desktop versions install local servers through Settings →
 * Plugins, whose upload takes a .zip whose plugin.json points `mcpServers` at the bundled .mcpb.
 */
const root = new URL('..', import.meta.url).pathname;
const stage = `${root}build/mcpb/`;
const output = `${root}dist/pokeidle-mcp.mcpb`;

await rm(stage, { recursive: true, force: true });
await mkdir(`${stage}server`, { recursive: true });
await mkdir(`${root}dist`, { recursive: true });

await build({
  entryPoints: [`${root}src/transports/stdio.ts`],
  outfile: `${stage}server/index.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  // CommonJS dependencies inside an ESM bundle still call `require`.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  legalComments: 'none',
});
await copyFile(`${root}assets/icon.png`, `${stage}icon.png`);
await copyFile(`${root}LICENSE`, `${stage}LICENSE`);

const manifest = {
  manifest_version: '0.3',
  name: 'pokeidle-mcp',
  display_name: 'PokeIdle',
  version: pkg.version,
  description: 'PokeIdle wiki, species and, with the PokeIdle Deck open, the live Market. Read-only.',
  long_description:
    'Reads the PokeIdle wiki, species sheets (types, stats, moves, PvP range and passive) and type chart straight from the game\'s public code, so it follows every game update. With the PokeIdle Deck open on this computer it also searches the live Market. It never logs in, never buys or sells, and only talks to pokeidle.io and the deck on 127.0.0.1. Source: https://github.com/darlanhms/pokeidle-mcp',
  author: { name: 'Darlan H.', url: 'https://github.com/darlanhms' },
  repository: { type: 'git', url: 'https://github.com/darlanhms/pokeidle-mcp' },
  homepage: 'https://github.com/darlanhms/pokeidle-mcp',
  license: 'MIT',
  icon: 'icon.png',
  server: {
    type: 'node',
    entry_point: 'server/index.mjs',
    mcp_config: {
      command: 'node',
      args: ['${__dirname}/server/index.mjs'],
      env: { POKEIDLE_MCP_CONNECT_DECK: '${user_config.connect_deck}' },
    },
  },
  user_config: {
    connect_deck: {
      type: 'boolean',
      title: 'Connect to the PokeIdle Deck',
      description:
        'Turns on the PokeIdle Deck local bridge on this computer (restart the deck afterwards). It lets this extension read the live Market and the game rules from your logged-in account. Read-only, local only.',
      default: true,
      required: false,
    },
  },
  tools: [
    { name: 'wiki_chapters', description: 'Lists the chapters of the official PokeIdle wiki' },
    { name: 'wiki_chapter', description: 'Reads a chapter of the official PokeIdle wiki' },
    { name: 'wiki_search', description: 'Searches the official PokeIdle wiki' },
    { name: 'species', description: 'Full sheet of a pokemon in PokeIdle' },
    { name: 'species_search', description: 'Finds PokeIdle species by type, PvP range, passive or stats' },
    { name: 'market_search', description: 'Live PokeIdle Market listings, through the PokeIdle Deck' },
  ],
  keywords: ['pokeidle', 'pokemon', 'game', 'wiki', 'market'],
  compatibility: { platforms: ['darwin', 'win32'], runtimes: { node: '>=20.0.0' } },
};
await writeFile(`${stage}manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);

const mcpb = `${root}node_modules/.bin/mcpb`;
execFileSync(mcpb, ['validate', `${stage}manifest.json`], { stdio: 'inherit' });
execFileSync(mcpb, ['pack', stage, output], { stdio: 'inherit' });
console.log(`Built ${output}`);

const pluginStage = `${root}build/plugin/`;
const pluginOutput = `${root}dist/pokeidle-mcp-plugin.zip`;
await rm(pluginStage, { recursive: true, force: true });
await rm(pluginOutput, { force: true });
await mkdir(`${pluginStage}.claude-plugin`, { recursive: true });
await copyFile(output, `${pluginStage}pokeidle-mcp.mcpb`);
const plugin = {
  name: 'pokeidle',
  version: pkg.version,
  description: manifest.description,
  author: { name: manifest.author.name, url: manifest.author.url },
  homepage: manifest.homepage,
  repository: manifest.repository.url,
  license: manifest.license,
  keywords: manifest.keywords,
  icon: '.claude-plugin/icon.png',
  // Everything the server reaches: the public game site, and the PokeIdle Deck on this computer.
  network: { hosts: ['pokeidle.io', '127.0.0.1'] },
  mcpServers: './pokeidle-mcp.mcpb',
};
await copyFile(`${root}assets/icon.png`, `${pluginStage}.claude-plugin/icon.png`);
await writeFile(`${pluginStage}.claude-plugin/plugin.json`, `${JSON.stringify(plugin, null, 2)}\n`);
execFileSync('zip', ['-r', '-X', pluginOutput, '.claude-plugin', 'pokeidle-mcp.mcpb'], { cwd: pluginStage, stdio: 'inherit' });
console.log(`Built ${pluginOutput}`);
