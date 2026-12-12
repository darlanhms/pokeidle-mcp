import { parseHTML } from 'linkedom';

/** The game's wiki turns its own HTML into markdown with `document.createElement`; in Node a light DOM is enough. */
export function ensureDom(): void {
  if ('document' in globalThis) return;
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  Object.assign(globalThis, { document });
}
