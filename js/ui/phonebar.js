// Phone result bar: the count, then only what a thumb needs — select for comparison, compare, and one
// "表示" menu that holds the less frequent controls (sort, list/table, grouping, columns, URL).
import { el, Selection, onWhileMounted, copyUrl } from './common.js';
import { openPop } from './pop.js';

export function phoneTools({ view, nav, menu }) {
  const selBtn = el('button', { type: 'button', class: 'btn sm', 'aria-pressed': 'false' }, '選択');
  const cnt = el('span', { class: 'cnt' });
  const cmpBtn = el('button', { type: 'button', class: 'btn sm primary', onclick: () => nav.go('compare', null, { ids: Selection.get() }) }, '比較', cnt);
  const menuBtn = el('button', { type: 'button', class: 'btn sm caret', 'aria-haspopup': 'dialog' }, '表示');
  // The comparison count is already on the 比較 tab at the bottom; it shows here only while selecting.
  const box = el('div', { class: 'ptools phoneonly' }, selBtn, cmpBtn, menuBtn);

  function refresh() {
    const k = Selection.get().length;
    cnt.textContent = String(k);
    const on = view.selecting;
    cmpBtn.classList.toggle('gone', k < 1 || !on);
    selBtn.textContent = on ? '完了' : '選択';
    selBtn.setAttribute('aria-pressed', String(on));
    selBtn.title = on ? '選択を終える（行をタップすると詳細が開く状態に戻ります）' : '行をタップして比較する技を選ぶ';
    selBtn.classList.toggle('on', on);
  }
  selBtn.addEventListener('click', () => { view.setSelecting(!view.selecting); refresh(); });
  menuBtn.addEventListener('click', () => openPop(menuBtn, (close) => el('div', { class: 'vmenu' },
    el('div', { class: 'phead' }, el('span', { class: 'grow' }, '表示と操作'),
      el('button', { type: 'button', class: 'close', 'aria-label': '閉じる', onclick: () => close() }, '×')),
    menu(close),
    Selection.get().length ? el('button', { type: 'button', class: 'btn', onclick: () => { Selection.clear(); view.refresh(); refresh(); close(); } }, `比較の選択を解除（${Selection.get().length}件）`) : null,
    el('button', { type: 'button', class: 'btn', onclick: (e) => copyUrl(e.currentTarget) }, 'URLをコピー')), { label: '表示と操作' }));
  onWhileMounted(box, 'selchange', refresh);
  refresh();
  return { node: box, refresh };
}

// A labelled row of choices for the menu (one tap each).
export function menuSeg(label, options, value, onPick) {
  const seg = el('div', { class: 'seg', role: 'group', 'aria-label': label },
    options.map(([v, t]) => el('button', { type: 'button', 'aria-pressed': String(v === value), onclick: (e) => {
      for (const b of seg.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      onPick(v);
    } }, t)));
  return el('div', { class: 'mrow' }, el('span', { class: 'label' }, label), seg);
}
