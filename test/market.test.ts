import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { DeckBridge } from '../src/core/deck.ts';
import { Market, marketQuery } from '../src/core/market.ts';
import { createServer } from '../src/core/server.ts';
import type { Species } from '../src/core/species.ts';
import type { ToolContext } from '../src/core/tools.ts';

test('the Market query uses the game names for order and the bridge names for filters', () => {
  const query = new URLSearchParams(marketQuery({ search: 'Dragonite', order: 'cheapest', currency: 'gold', minGrade: 3.5, minPotential: 3, type: 'dragon' }).split('?')[1]);
  assert.equal(query.get('order'), 'baratos');
  assert.equal(query.get('currency'), 'gold');
  assert.equal(query.get('search'), 'Dragonite');
  assert.equal(query.get('type'), 'DRAGON');
  assert.equal(query.get('minGrade'), '3.5');
  assert.equal(query.get('minPotential'), '3');
  assert.equal(new URLSearchParams(marketQuery({ currency: 'any' }).split('?')[1]).get('currency'), null);
});

const LISTING = {
  id: 3354125,
  preco: 28000000,
  moeda: 'gold',
  expiraEm: 1797174317852,
  ficha: { nome: 'Dragonite', speciesId: 149, nota: 3.7, potencia: 3, level: 100, shiny: false, ivs: { hp: 19, atk: 31, def: 16, spAtk: 22, spDef: 1, speed: 19 }, ivTotal: 108, poder: 396, tipos: ['DRAGON', 'FLYING'] },
};

const fakeDeck = { get: async () => ({ total: 1, pagina: 0, porPagina: 24, listings: [LISTING] }) } as unknown as DeckBridge;
const fakeSpecies = {
  sheet: async () => ({ version: '1', sheet: { name: 'Dragonite', types: ['DRAGON', 'FLYING'], pvp: { range: 1, passive: null } } }),
} as unknown as Species;

test('listings are turned into plain fields and enriched with the species PvP data', async () => {
  const page = await new Market(fakeDeck, fakeSpecies).search({});
  assert.equal(page.total, 1);
  assert.equal(page.page, 1);
  const l = page.listings[0];
  assert.equal(l.pokemon, 'Dragonite');
  assert.equal(l.price, 28000000);
  assert.equal(l.grade, 3.7);
  assert.equal(l.potential, 3);
  assert.equal(l.ivTotal, 108);
  assert.equal(l.pvpRange, 1);
  assert.equal(l.expiresAt, new Date(1797174317852).toISOString());
});

async function toolNames(ctx: ToolContext) {
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  await createServer(ctx).connect(serverSide);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(clientSide);
  const tools = (await client.listTools()).tools;
  await client.close();
  return tools;
}

test('market_search only exists when the deck is available', async () => {
  const withoutDeck = await toolNames({ wiki: {}, species: {} } as unknown as ToolContext);
  assert.ok(!withoutDeck.some((t) => t.name === 'market_search'));
  const withDeck = await toolNames({ wiki: {}, species: {}, market: new Market(fakeDeck, fakeSpecies) } as unknown as ToolContext);
  const market = withDeck.find((t) => t.name === 'market_search');
  assert.ok(market);
  assert.equal(market.annotations?.readOnlyHint, true);
});
