import { ensureDom } from './dom.ts';
import type { GameModules } from './game-modules.ts';
import { MISSING_SERVER_DATA_NOTICE, noServerData, type ServerData, type ServerDataSource } from './server-data.ts';

export type Language = 'pt' | 'en' | 'es';

/** The shape of the game's `pokepedia.mjs` exports this project relies on. */
interface Pokepedia {
  CAPITULOS: { id: string; grupo: string }[];
  tituloDoCapitulo(id: string, lang: Language): string;
  tituloDoGrupo(group: string, lang: Language): string;
  wikiEmTexto(lang: Language, data: object, header?: string): string;
}

export interface Chapter {
  id: string;
  title: string;
  group: string;
  text: string;
  /** Has values that depend on the game server and were not available. */
  incomplete: boolean;
}

export interface FullWiki {
  version: string;
  language: Language;
  chapters: Chapter[];
  /** Where the server values came from, or null when the wiki was generated without them. */
  serverData: string | null;
}

export interface SearchHit {
  id: string;
  title: string;
  matches: number;
  excerpts: string[];
}

export const WIKI_MODULE = 'pokepedia.mjs';

/** The game's Pokepedia: the same text its "copy the whole wiki" button produces, generated from `shared/` rules. */
export class Wiki {
  private readonly modules: GameModules;
  private readonly serverData: ServerDataSource;
  private readonly built = new Map<string, Promise<FullWiki>>();

  constructor(modules: GameModules, serverData: ServerDataSource = noServerData) {
    this.modules = modules;
    this.serverData = serverData;
  }

  async load(language: Language = 'pt'): Promise<FullWiki> {
    const version = await this.modules.version();
    const data = await this.serverData.get();
    const key = `${version}|${language}|${data?.at ?? 0}`;
    let pending = this.built.get(key);
    if (!pending) {
      pending = this.build(language, data);
      this.built.set(key, pending);
      pending.catch(() => this.built.delete(key));
    }
    return pending;
  }

  async chapter(id: string, language: Language = 'pt'): Promise<{ version: string; chapter: Chapter } | null> {
    const wiki = await this.load(language);
    const chapter = wiki.chapters.find((c) => c.id === id);
    return chapter ? { version: wiki.version, chapter } : null;
  }

  async search(term: string, language: Language = 'pt', limit = 8): Promise<{ version: string; hits: SearchHit[] }> {
    const wiki = await this.load(language);
    const needle = normalize(term.trim());
    if (!needle) return { version: wiki.version, hits: [] };
    const hits: SearchHit[] = [];
    for (const c of wiki.chapters) {
      const haystack = normalize(c.text);
      const positions: number[] = [];
      for (let i = haystack.indexOf(needle); i >= 0; i = haystack.indexOf(needle, i + needle.length)) positions.push(i);
      const inTitle = normalize(c.title).includes(needle);
      if (!positions.length && !inTitle) continue;
      hits.push({
        id: c.id,
        title: c.title,
        matches: positions.length + (inTitle ? 1 : 0),
        excerpts: positions.slice(0, 3).map((i) => excerpt(c.text, i, needle.length)),
      });
    }
    hits.sort((a, b) => b.matches - a.matches);
    return { version: wiki.version, hits: hits.slice(0, limit) };
  }

  private async build(language: Language, data: ServerData | null): Promise<FullWiki> {
    ensureDom();
    const { module, version } = await this.modules.import<Pokepedia>(WIKI_MODULE);
    const text = module.wikiEmTexto(language, data?.values ?? {});
    const chapters = splitChapters(module, language, text).map((c) => markGaps(c, data));
    return { version, language, chapters, serverData: data?.origin ?? null };
  }
}

/**
 * The wiki only exports the whole text (its HTML-to-markdown converter is internal), so chapters are cut at their
 * `## ...` titles, in the same `CAPITULOS` order `wikiEmTexto` writes them.
 */
export function splitChapters(
  module: Pick<Pokepedia, 'CAPITULOS' | 'tituloDoCapitulo' | 'tituloDoGrupo'>,
  language: Language,
  text: string,
): Chapter[] {
  let cursor = 0;
  const starts = module.CAPITULOS.map((chapter) => {
    const title = module.tituloDoCapitulo(chapter.id, language);
    const heading = `## ${title}\n`;
    const at = text.indexOf(heading, cursor);
    if (at < 0) throw new Error(`Chapter "${chapter.id}" not found in the wiki text`);
    cursor = at + heading.length;
    return { chapter, title, start: cursor };
  });
  return starts.map(({ chapter, title, start }, i) => {
    const end = i + 1 < starts.length ? text.lastIndexOf('## ', starts[i + 1].start - 1) : text.length;
    const body = text.slice(start, end).replace(/\n# [^\n]*\s*$/, '').trim();
    return { id: chapter.id, title, group: module.tituloDoGrupo(chapter.grupo, language), text: body, incomplete: false };
  });
}

/**
 * Without the server values the wiki writes `undefined`/`NaN` where a number would go, and the type chart comes
 * out with only its diagonal (it looks like "everything is neutral"). Both would mislead, so they become "?" and a
 * notice.
 */
export function markGaps(c: Chapter, data: ServerData | null): Chapter {
  let text = c.text.replace(/\b(?:undefined|NaN)\b/g, '?');
  if (c.id === 'tipos' && !data?.values.tabelaTipos) {
    text = text.replace(/(### [^\n]*tabela[^\n]*\n)[\s\S]*?(?=\n### |$)/i, (_, heading: string) =>
      `${heading}\nThe type effectiveness chart comes from the game server and is not available in this lookup.\n`,
    );
  }
  if (text === c.text) return c;
  return { ...c, text: `> ${MISSING_SERVER_DATA_NOTICE}\n\n${text}`, incomplete: true };
}

function normalize(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function excerpt(text: string, i: number, length: number): string {
  const from = Math.max(0, i - 120);
  const to = Math.min(text.length, i + length + 120);
  return `${from > 0 ? '…' : ''}${text.slice(from, to).replace(/\s+/g, ' ').trim()}${to < text.length ? '…' : ''}`;
}
