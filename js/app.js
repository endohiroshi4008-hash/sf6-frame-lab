// Entry point: loads the data, routes by URL hash and keeps browser back / forward in sync.
import { parseHash, buildHash } from './state.js';
import { el, clear, initData, App, Selection, onWhileMounted } from './ui/common.js';
import { renderSearch } from './ui/search.js';
import { renderCharacter } from './ui/character.js';
import { renderCompare } from './ui/compare.js';
import { renderPunish } from './ui/punish.js';
import { renderCalc } from './ui/calc-page.js';
import { renderAbout } from './ui/about.js';
import { closeDetail } from './ui/detail.js';

// label: page title / lg: desktop nav / sh: phone nav / ic: phone nav glyph
const PAGES = {
  search: { label: '全技横断検索', lg: '横断検索', sh: '検索', ic: '⌕', render: (m, arg, s, nav) => renderSearch(m, s, nav) },
  char: { label: 'キャラ別フレーム表', lg: 'キャラ別', sh: 'キャラ', ic: '☰', render: (m, arg, s, nav) => renderCharacter(m, arg, s, nav) },
  compare: { label: '技の比較', lg: '技比較', sh: '比較', ic: '⇆', render: (m, arg, s, nav) => renderCompare(m, s, nav) },
  punish: { label: '確定反撃の候補', lg: '確定反撃', sh: '反撃', ic: '↯', render: (m, arg, s, nav) => renderPunish(m, s, nav) },
  calc: { label: 'フレーム計算', lg: 'フレーム計算', sh: '計算', ic: '∑', render: (m, arg, s, nav) => renderCalc(m, s, nav) },
  about: { label: 'データについて', render: (m) => renderAbout(m), hidden: true },
};

const main = document.getElementById('main');
const navEl = document.getElementById('nav');
const titleEl = document.getElementById('ptitle');
const dataLink = document.getElementById('datalink');

let lastHash = null;

const nav = {
  // Go to a page (new history entry) and render it.
  go(page, arg, state) {
    const h = buildHash(page, arg, state);
    if (h !== location.hash) history.pushState(null, '', h);
    route();
  },
  // Write the current page's state to the URL without re-rendering.
  replace(page, arg, state, push) {
    const h = buildHash(page, arg, state);
    lastHash = h;
    if (h === location.hash) return;
    if (push) history.pushState(null, '', h);
    else history.replaceState(null, '', h);
  },
};

let gen = 0;
let firstRoute = true;

function route() {
  lastHash = location.hash;
  const myGen = ++gen;
  // A page may write its state to the URL after a delay; writes from a page that is no longer shown are dropped.
  const pageNav = {
    go: (...a) => nav.go(...a),
    replace: (...a) => { if (myGen === gen) nav.replace(...a); },
  };
  const { page, arg, state } = parseHash(location.hash);
  const p = PAGES[page] ? page : 'search';
  for (const a of navEl.querySelectorAll('a')) {
    if (a.dataset.page === p) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (p === 'about') dataLink.setAttribute('aria-current', 'page'); else dataLink.removeAttribute('aria-current');
  closeDetail(true);
  document.querySelectorAll('.pop').forEach((x) => x.remove());
  clear(main);
  const t0 = performance.now();
  PAGES[p].render(main, arg, state, pageNav);
  const ms = performance.now() - t0;
  if (firstRoute) { App.perf.firstRender = ms; firstRoute = false; }
  App.perf.lastRender = ms;
  titleEl.textContent = PAGES[p].label;
  document.title = `${PAGES[p].label}｜SF6 Frame Lab`;
}

function setupTheme() {
  const btn = document.getElementById('theme');
  const apply = (t) => {
    document.documentElement.dataset.theme = t;
    const other = t === 'dark' ? 'ライト' : 'ダーク';
    btn.setAttribute('aria-label', `${other}表示に切り替え`);
    btn.title = `${other}表示に切り替え（現在：${t === 'dark' ? 'ダーク' : 'ライト'}）`;
  };
  apply(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  btn.addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    apply(t);
    try { localStorage.setItem('sf6lab.theme', t); } catch { /* storage may be blocked */ }
  });
}

function buildNav() {
  for (const [k, p] of Object.entries(PAGES)) {
    if (p.hidden) continue;
    const a = el('a', { href: `#/${k}`, dataset: { page: k } },
      el('span', { class: 'ic', 'aria-hidden': 'true' }, p.ic),
      el('span', { class: 'tx' }, el('span', { class: 'lg' }, p.lg), el('span', { class: 'sh' }, p.sh)));
    if (k === 'compare') {
      const badge = el('span', { class: 'badge', hidden: true });
      a.append(badge);
      const upd = () => {
        const n = Selection.get().length;
        badge.hidden = n === 0;
        badge.textContent = String(n);
        a.setAttribute('aria-label', n ? `${p.lg}（選択中 ${n}件）` : p.lg);
      };
      onWhileMounted(a, 'selchange', upd);
      a._upd = upd;
    }
    navEl.append(a);
  }
}

async function start() {
  App.perf = { start: performance.now() };
  setupTheme();
  buildNav();
  try {
    const res = await fetch('data/sf6.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    App.perf.fetched = performance.now() - App.perf.start;
    initData(json);
  } catch (e) {
    clear(main).append(el('div', { class: 'box', role: 'alert' },
      el('h1', {}, 'データを読み込めませんでした'),
      el('p', {}, `理由：${e.message}`),
      el('p', { class: 'note' }, 'ページを再読み込みしてください。ファイルを直接開いている場合は、ローカルサーバーから開いてください（docs/PUBLISH.md）。'),
      el('button', { type: 'button', class: 'btn primary', onclick: () => location.reload() }, '再読み込み')));
    return;
  }
  navEl.querySelector('[data-page="compare"]')?._upd?.();
  const onNav = () => { if (location.hash !== lastHash) route(); };
  window.addEventListener('popstate', onNav);
  window.addEventListener('hashchange', onNav);
  route();
  App.perf.ready = performance.now() - App.perf.start;
}

start();

// 「/」で検索欄へ（入力中は普通の文字として扱う）。
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"], dialog')) return;
  const box = document.querySelector('#main input[type=search]');
  if (box) { e.preventDefault(); box.focus(); box.select(); }
});
