// Minimal browser environment on jsdom for integration tests (no layout engine: rendering widths
// and scrolling are not checked here; see docs/VERIFICATION.md).
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';

export async function startApp() {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    .replace(/<script type="module"[^>]*><\/script>/, '');
  const dom = new JSDOM(html, { url: 'https://example.test/sf6-frame-lab/', pretendToBeVisual: true, runScripts: 'outside-only' });
  const w = dom.window;
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
  const data = readFileSync(new URL('../data/sf6.json', import.meta.url), 'utf8');
  const g = globalThis;
  for (const k of ['window', 'document', 'location', 'history', 'localStorage', 'sessionStorage', 'navigator', 'Node', 'Event',
    'HTMLElement', 'matchMedia', 'getComputedStyle', 'prompt', 'innerWidth']) {
    try { Object.defineProperty(g, k, { value: w[k], configurable: true, writable: true }); } catch { /* ignore */ }
  }
  g.window = w;
  g.innerWidth = 1280;
  g.fetch = async (url) => {
    if (String(url).endsWith('data/sf6.json')) return { ok: true, status: 200, json: async () => JSON.parse(data) };
    return { ok: false, status: 404 };
  };
  w.fetch = g.fetch;
  g.addEventListener = w.addEventListener.bind(w);
  g.removeEventListener = w.removeEventListener.bind(w);
  await import('../js/app.js');
  await waitFor(() => w.document.querySelector('.count'));
  return w;
}

export async function waitFor(fn, ms = 3000) {
  const t0 = Date.now();
  for (;;) {
    const r = fn();
    if (r) return r;
    if (Date.now() - t0 > ms) throw new Error('timeout waiting for condition');
    await new Promise((r2) => setTimeout(r2, 10));
  }
}

export const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
