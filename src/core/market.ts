import type { DeckBridge } from './deck.ts';
import type { Species } from './species.ts';

export interface MarketFilter {
  search?: string;
  type?: string;
  currency?: 'gold' | 'orb' | 'any';
  order?: 'cheapest' | 'priciest' | 'recent';
  minGrade?: number;
  maxGrade?: number;
  minPotential?: number;
  maxPotential?: number;
  minLevel?: number;
  maxLevel?: number;
  minPrice?: number;
  maxPrice?: number;
  shinyOnly?: boolean;
  page?: number;
}

export interface MarketListing {
  listingId: number;
  pokemon: string;
  speciesId: number;
  price: number;
  currency: string;
  grade: number | null;
  potential: number | null;
  level: number | null;
  shiny: boolean;
  ivs: Record<string, number> | null;
  ivTotal: number | null;
  quality: number | null;
  power: number | null;
  stats: Record<string, number> | null;
  types: string[];
  pvpRange: number | null;
  pvpPassive: string | null;
  expiresAt: string | null;
}

export interface MarketPage {
  total: number;
  page: number;
  perPage: number;
  listings: MarketListing[];
}

/** The pokemon part of a Market listing as the game sends it. */
interface GameSheet {
  nome?: string;
  speciesId?: number;
  nota?: number;
  potencia?: number;
  level?: number;
  shiny?: boolean;
  ivs?: Record<string, number>;
  ivTotal?: number;
  quality?: number;
  poder?: number;
  stats?: Record<string, number>;
  tipos?: string[];
}

interface GameListing {
  id: number;
  preco: number;
  moeda: string;
  expiraEm?: number;
  ficha?: GameSheet;
}

const ORDER = { cheapest: 'baratos', priciest: 'caros', recent: 'recentes' } as const;

export function marketQuery(filter: MarketFilter): string {
  const params = new URLSearchParams({ kind: 'pokemon', order: ORDER[filter.order ?? 'cheapest'] });
  if (filter.currency && filter.currency !== 'any') params.set('currency', filter.currency);
  if (filter.search) params.set('search', filter.search);
  if (filter.type) params.set('type', filter.type.toUpperCase());
  if (filter.shinyOnly) params.set('shiny', 'true');
  if (filter.page) params.set('page', String(filter.page));
  const ranges: [keyof MarketFilter, string][] = [
    ['minGrade', 'minGrade'], ['maxGrade', 'maxGrade'], ['minPotential', 'minPotential'], ['maxPotential', 'maxPotential'],
    ['minLevel', 'minLevel'], ['maxLevel', 'maxLevel'], ['minPrice', 'minPrice'], ['maxPrice', 'maxPrice'],
  ];
  for (const [key, param] of ranges) if (filter[key] !== undefined) params.set(param, String(filter[key]));
  return `/market?${params}`;
}

/** Live Market listings, read through the PokeIdle Deck on this machine (local only). */
export class Market {
  private readonly deck: DeckBridge;
  private readonly species: Species;

  constructor(deck: DeckBridge, species: Species) {
    this.deck = deck;
    this.species = species;
  }

  async search(filter: MarketFilter): Promise<MarketPage> {
    const answer = await this.deck.get<{ total?: number; pagina?: number; porPagina?: number; listings: GameListing[] }>(marketQuery(filter));
    const listings = await Promise.all(answer.listings.filter((l) => l.ficha).map((l) => this.describe(l)));
    // The game counts pages from 0; callers count from 1.
    return { total: answer.total ?? listings.length, page: (answer.pagina ?? 0) + 1, perPage: answer.porPagina ?? listings.length, listings };
  }

  private async describe(listing: GameListing): Promise<MarketListing> {
    const sheet = listing.ficha!;
    const species = sheet.speciesId ? await this.species.sheet(sheet.speciesId).catch(() => null) : null;
    const known = species && 'sheet' in species ? species.sheet : null;
    return {
      listingId: listing.id,
      pokemon: sheet.nome ?? known?.name ?? '?',
      speciesId: sheet.speciesId ?? 0,
      price: listing.preco,
      currency: listing.moeda,
      grade: sheet.nota ?? null,
      potential: sheet.potencia ?? null,
      level: sheet.level ?? null,
      shiny: sheet.shiny === true,
      ivs: sheet.ivs ?? null,
      ivTotal: sheet.ivTotal ?? null,
      quality: sheet.quality ?? null,
      power: sheet.poder ?? null,
      stats: sheet.stats ?? null,
      types: sheet.tipos ?? known?.types ?? [],
      pvpRange: known?.pvp.range ?? null,
      pvpPassive: known?.pvp.passive?.name ?? null,
      expiresAt: listing.expiraEm ? new Date(listing.expiraEm).toISOString() : null,
    };
  }
}
