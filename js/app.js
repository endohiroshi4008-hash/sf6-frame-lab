// Entry point: loads data, routes by URL hash, keeps browser back/forward in sync.
import { parseHash, buildHash } from './state.js';
import { el, clear, initData } from './ui/common.js';
import { renderSearch } from './ui/search.js';
import { renderCharacter } from './ui/character.js';
import { renderCompare } from './ui/compare.js';
import { renderPunish } from './ui/punish.js';
import { renderCalc } from './ui/calc-page.js';
import { renderAbout } from './ui/about.js';

const PAGES = {
  search: { label: '全技横断検索', render: (m, arg, s, nav) => renderSearch(m, s, nav) },
  char: { label: 'キャラ別フレーム表', render: (m, arg, s, nav) => renderCharacter(m, arg, s, nav) },
  compare: { label: '技性能比較', render: (m, arg, s, nav) => renderCompare(m, s, nav) },
  punish: { label: '確定反撃検索', render: (m, arg, s, nav) => renderPunish(m, s, nav) },
  calc: { label: 'フレーム計算', render: (m, arg, s, nav) => renderCalc(m, s, nav) },
  about: { label: 'データについて', render: (m) => renderAbout(m) },
};

const main = document.getElementById('main');
const navEl = document.getElementById('nav');

let lastHash = null;

const nav = {
  // Navigate (new history entry) and render.
  go(page, arg, state, forceRender = false) {
    const h = buildHash(page, arg, state);
    if (h === location.hash || forceRender) {
      history.pushState(null, '', h);
      route();
    } else {
      location.hash = h;
    }
  },
  // Update the URL for the current page without re-rendering.
  replace(page, arg, state, push) {
    const h = buildHash(page, arg, state);
    lastHash = h;
    if (h === location.hash) return;
    if (push) history.pushState(null, '', h);
    else history.replaceState(null, '', h);
  },
};

let gen = 0;

function route() {
  lastHash = location.hash;
  const myGen = ++gen;
  // Pages write their state to the URL, sometimes after a delay; writes from a page that is no longer shown are dropped.
  const pageNav = {
    go: (...a) => nav.go(...a),
    replace: (...a) => { if (myGen === gen) nav.replace(...a); },
  };
  const { page, arg, state } = parseHash(location.hash);
  const p = PAGES[page] ? page : 'search';
  for (const a of navEl.querySelectorAll('a')) a.classList.toggle('on', a.dataset.page === p);
  clear(main);
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  PAGES[p].render(main, arg, state, pageNav);
  document.title = `${PAGES[p].label}｜SF6 Frame Lab`;
}

function setupTheme() {
  const saved = localStorage.getItem('sf6lab.theme');
  const apply = (t) => { document.documentElement.dataset.theme = t; };
  apply(saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  document.getElementById('theme').addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    apply(t);
    localStorage.setItem('sf6lab.theme', t);
  });
}

async function start() {
  setupTheme();
  for (const [k, p] of Object.entries(PAGES)) {
    navEl.append(el('a', { href: `#/${k}`, dataset: { page: k } }, p.label));
  }
  try {
    const res = await fetch('data/sf6.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    initData(await res.json());
  } catch (e) {
    clear(main).append(el('p', { class: 'warnbox' }, `データを読み込めませんでした（${e.message}）。ファイルを直接開いた場合は、ローカルサーバーから開いてください（docs/PUBLISH.md）。`));
    return;
  }
  const onNav = () => { if (location.hash !== lastHash) route(); };
  window.addEventListener('popstate', onNav);
  window.addEventListener('hashchange', onNav);
  route();
}

start();
