import { parseHTML } from 'linkedom';

/** A wiki do jogo converte o próprio HTML em markdown com `document.createElement`; no Node, um DOM leve basta. */
export function garantirDom(): void {
  if ('document' in globalThis) return;
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  Object.assign(globalThis, { document });
}
