import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { GAME_ORIGIN, getFromGame, type FetchLike } from './game-site.ts';

export interface GameModulesOptions {
  cacheDir?: string;
  /** Only for tests; production always uses the real `fetch` through `getFromGame`. */
  fetchImpl?: FetchLike;
  /** How long a read of the game version is trusted before asking again. */
  versionTtlMs?: number;
  now?: () => number;
}

const IMPORT_SPECIFIERS = /(?:import|export)\s*(?:[^'"`;]*?\sfrom\s*)?['"]([^'"]+\.m?js)['"]|import\(\s*['"]([^'"]+\.m?js)['"]\s*\)/g;

export function defaultCacheDir(): string {
  if (process.env.POKEIDLE_MCP_CACHE) return process.env.POKEIDLE_MCP_CACHE;
  const xdg = process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
  return join(xdg, 'pokeidle-mcp');
}

/**
 * Downloads the ES modules the game serves publicly (the wiki, the rules in `shared/`) and imports them in Node.
 * Each game version gets its own folder, so an update never mixes old and new files.
 */
export class GameModules {
  readonly cacheDir: string;
  private readonly fetchImpl?: FetchLike;
  private readonly versionTtlMs: number;
  private readonly now: () => number;
  private lastVersion: { version: string; at: number } | null = null;
  private readonly graphs = new Map<string, Promise<void>>();

  constructor(options: GameModulesOptions = {}) {
    this.cacheDir = options.cacheDir ?? defaultCacheDir();
    this.fetchImpl = options.fetchImpl;
    this.versionTtlMs = options.versionTtlMs ?? 10 * 60_000;
    this.now = options.now ?? Date.now;
  }

  async version(): Promise<string> {
    if (this.lastVersion && this.now() - this.lastVersion.at < this.versionTtlMs) return this.lastVersion.version;
    const html = await this.download(this.url('app'));
    const version = html.match(/app\.js\?v=([0-9][0-9.]*)/)?.[1];
    if (!version) throw new Error('Could not find the game version on the /app page');
    this.lastVersion = { version, at: this.now() };
    return version;
  }

  async import<T = Record<string, unknown>>(path: string): Promise<{ module: T; version: string }> {
    const version = await this.version();
    const dir = join(this.cacheDir, version);
    const url = this.url(path);
    await this.downloadGraph(url, dir);
    const module = (await import(pathToFileURL(this.fileFor(url, dir)).href)) as T;
    return { module, version };
  }

  async json<T = unknown>(path: string): Promise<{ data: T; version: string }> {
    const { text, version } = await this.file(path);
    return { data: JSON.parse(text) as T, version };
  }

  /** Any file from the game site, kept in the cache of the current version. */
  async file(path: string): Promise<{ text: string; version: string }> {
    const version = await this.version();
    const url = this.url(path);
    const file = this.fileFor(url, join(this.cacheDir, version));
    if (!(await exists(file))) await save(file, await this.download(url));
    return { text: await readFile(file, 'utf8'), version };
  }

  /**
   * Imports a module written here as if it were published at `path` on the game site: its imports resolve
   * against the site and are downloaded like any other module's.
   */
  async importGenerated<T = Record<string, unknown>>(path: string, source: string): Promise<T> {
    const version = await this.version();
    const dir = join(this.cacheDir, version);
    const url = this.url(path);
    const children = await this.saveModule(url, dir, source);
    await Promise.all(children.map((child) => this.downloadGraph(child, dir)));
    return (await import(pathToFileURL(this.fileFor(url, dir)).href)) as T;
  }

  private url(path: string): string {
    return new URL(path, `${GAME_ORIGIN}/`).href;
  }

  private fileFor(url: string, dir: string): string {
    return join(dir, 'site', new URL(url).pathname);
  }

  /** A published version never changes, so a fully downloaded graph is valid forever. */
  private downloadGraph(url: string, dir: string): Promise<void> {
    const key = `${dir}|${url}`;
    let pending = this.graphs.get(key);
    if (!pending) {
      pending = this.downloadGraphUncached(url, dir);
      this.graphs.set(key, pending);
      pending.catch(() => this.graphs.delete(key));
    }
    return pending;
  }

  private async downloadGraphUncached(url: string, dir: string): Promise<void> {
    const marker = join(dir, 'graphs', encodeURIComponent(new URL(url).pathname));
    if (await exists(marker)) return;
    const seen = new Set<string>();
    const queue = [url];
    while (queue.length) {
      const batch = queue.splice(0).filter((u) => !seen.has(u));
      batch.forEach((u) => seen.add(u));
      const children = await Promise.all(batch.map((u) => this.saveModule(u, dir)));
      queue.push(...children.flat());
    }
    await save(marker, [...seen].join('\n'));
  }

  private async saveModule(url: string, dir: string, givenSource?: string): Promise<string[]> {
    const source = givenSource ?? (await this.download(url));
    const file = this.fileFor(url, dir);
    const children: string[] = [];
    // In the browser, `../shared/x.mjs` from the site root stops at the root; on disk it does not. So every
    // import is resolved the way the browser would and rewritten as a relative path inside the version folder.
    const rewritten = source.replace(IMPORT_SPECIFIERS, (statement: string, staticSpec?: string, dynamicSpec?: string) => {
      const specifier = (staticSpec ?? dynamicSpec)!;
      const target = new URL(specifier, url);
      if (target.origin !== GAME_ORIGIN) return statement;
      children.push(target.href);
      let rel = relative(dirname(file), this.fileFor(target.href, dir)).split('\\').join('/');
      if (!rel.startsWith('.')) rel = `./${rel}`;
      return statement.replace(specifier, rel);
    });
    await save(file, rewritten);
    return children;
  }

  private async download(url: string): Promise<string> {
    const response = await getFromGame(url, this.fetchImpl);
    if (!response.ok) throw new Error(`${response.status} while downloading ${url}`);
    return response.text();
  }
}

async function save(file: string, content: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}
