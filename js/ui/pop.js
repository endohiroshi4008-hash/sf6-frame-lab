// Popovers, dialogs, the character picker and the move picker.
import { CATEGORIES } from '../fields.js';
import { el, clear, App, charName, isPhone, renderCell, renderCommand } from './common.js';
import { normText } from '../engine.js';

const FOCUSABLE = 'input, select, textarea, button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

// Hiragana typed by a person also matches katakana names.
export const kana = (s) => normText(s).replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

export function closePops() {
  document.querySelectorAll('.pop, .popbg').forEach((x) => { if (x._close) x._close(); else x.remove(); });
}

// A popover anchored under `anchor` (a bottom sheet on phones). build(close) returns its content.
export function openPop(anchor, build, { label = '', onClose } = {}) {
  closePops();
  const pop = el('div', { class: 'pop', role: 'dialog', 'aria-label': label });
  const bg = el('div', { class: 'popbg' });
  let closed = false;
  function close(returnFocus = true) {
    if (closed) return;
    closed = true;
    pop.remove(); bg.remove();
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('pointerdown', onDown, true);
    anchor.setAttribute('aria-expanded', 'false');
    if (returnFocus && anchor.isConnected) anchor.focus();
    if (onClose) onClose();
  }
  pop._close = () => close(false);
  function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }
  function onDown(e) { if (!pop.contains(e.target) && !anchor.contains(e.target)) close(false); }
  pop.append(build(close));
  if (isPhone()) document.body.append(bg);
  document.body.append(pop);
  if (!isPhone()) {
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth || 300;
    const vw = document.documentElement.clientWidth || window.innerWidth;
    pop.style.left = Math.max(8, Math.min(r.left, vw - w - 8)) + window.scrollX + 'px';
    pop.style.top = r.bottom + window.scrollY + 4 + 'px';
  }
  anchor.setAttribute('aria-expanded', 'true');
  document.addEventListener('keydown', onKey, true);
  setTimeout(() => document.addEventListener('pointerdown', onDown, true), 0);
  const first = pop.querySelector('input[type=search], input[type=text]') || pop.querySelector(FOCUSABLE);
  if (first && !isPhone()) first.focus();
  else if (first) first.focus({ preventScroll: true });
  return { node: pop, close };
}

// Modal dialog. On phones it is a bottom sheet unless `full` is set.
export function openDialog({ title, cls = '', body, footer, onClose, sheet = true }) {
  const back = document.activeElement;
  const dlg = el('dialog', { class: cls + (sheet ? ' sheet' : ''), 'aria-label': title });
  const close = () => dlg.close();
  const wrap = el('div', { class: 'dlg' },
    el('header', {}, el('h2', {}, title), el('button', { type: 'button', class: 'close', 'aria-label': '閉じる', onclick: close }, '×')),
    el('div', { class: 'body' }, body),
    footer ? el('footer', {}, footer) : null);
  dlg.append(wrap);
  dlg.addEventListener('close', () => {
    dlg.remove();
    if (onClose) onClose();
    if (back && back.isConnected) back.focus();
  });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  document.body.append(dlg);
  dlg.showModal();
  const first = wrap.querySelector('.body ' + FOCUSABLE);
  if (first) first.focus();
  return { dlg, close, body: wrap.querySelector('.body') };
}

// Character picker. multi: a Set of ids is edited in place; single: onPick(id).
export function charPicker(anchor, { multi = false, selected, onChange, onPick, onClose, title = 'キャラクターを選ぶ', allowUnpublished = false }) {
  return openPop(anchor, (close) => {
    const q = el('input', { type: 'search', class: 'search', placeholder: '名前で絞り込み（ひらがな可）', 'aria-label': 'キャラクター名で絞り込み' });
    const list = el('div', { class: 'charlist', role: 'group', 'aria-label': 'キャラクター' });
    const status = el('span', { class: 'note', role: 'status' });
    function draw() {
      clear(list);
      const t = kana(q.value);
      let shown = 0;
      for (const c of App.chars) {
        if (t && !kana(c.name).includes(t) && !c.id.includes(t)) continue;
        shown++;
        const unpub = c.status !== 'acquired';
        const attrs = { type: 'button', dataset: { id: c.id } };
        if (multi) attrs['aria-pressed'] = String(selected.has(c.id));
        else if (c.id === selected) attrs['aria-current'] = 'true';
        if (unpub && !allowUnpublished) { attrs.disabled = true; attrs.title = 'フレームデータが公式に未公開です'; }
        list.append(el('button', attrs, c.name, unpub ? el('small', {}, '未公開') : null));
      }
      if (!shown) list.append(el('p', { class: 'note' }, '該当するキャラクターがいません'));
      if (multi) status.textContent = selected.size ? `${selected.size}人を選択中` : '未選択（全キャラが対象）';
    }
    list.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-id]');
      if (!b || b.disabled) return;
      if (multi) {
        if (selected.has(b.dataset.id)) selected.delete(b.dataset.id); else selected.add(b.dataset.id);
        b.setAttribute('aria-pressed', String(selected.has(b.dataset.id)));
        status.textContent = selected.size ? `${selected.size}人を選択中` : '未選択（全キャラが対象）';
        onChange && onChange(selected);
      } else {
        close();
        onPick(b.dataset.id);
      }
    });
    q.addEventListener('input', draw);
    q.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const b = list.querySelector('button[data-id]:not([disabled])');
      if (b) { e.preventDefault(); b.click(); }
    });
    draw();
    const body = el('div', { class: 'charpick' }, el('div', { class: 'phead' }, el('span', { class: 'grow' }, title),
      el('button', { type: 'button', class: 'close', 'aria-label': '閉じる', onclick: () => close() }, '×')), q, list);
    if (multi) {
      body.append(el('div', { class: 'foot2' }, status,
        el('span', { class: 'row' },
          el('button', { type: 'button', class: 'btn sm', onclick: () => { selected.clear(); draw(); onChange && onChange(selected); } }, '選択を解除'),
          el('button', { type: 'button', class: 'btn sm primary', onclick: () => close() }, '決定'))));
    }
    return body;
  }, { label: title, onClose });
}

// Move picker dialog: choose a character, filter by name / command, pick one move.
export function openMovePicker({ title = '技を選ぶ', charId, moveId, onPick, cats = null }) {
  let ch = charId || App.chars.find((c) => c.status === 'acquired').id;
  const chSel = el('select', { 'aria-label': 'キャラクター' },
    App.chars.map((c) => el('option', { value: c.id, selected: c.id === ch, disabled: c.status !== 'acquired' }, c.name + (c.status !== 'acquired' ? '（未公開）' : ''))));
  const q = el('input', { type: 'search', placeholder: '技名・コマンドで絞り込み', 'aria-label': '技名・コマンドで絞り込み' });
  const list = el('div', { class: 'mplist' });
  let close;
  function draw() {
    clear(list);
    const t = kana(q.value);
    const moves = (App.byChar[ch] || []).filter((m) => (!cats || cats.includes(m.cat))
      && (!t || kana(m.name).includes(t) || kana(m.cmd.tok.map((x) => x[1]).join('') + m.cmd.text).includes(t)));
    if (!moves.length) { list.append(el('p', { class: 'empty' }, '該当する技がありません')); return; }
    for (const cat of CATEGORIES) {
      const ms = moves.filter((m) => m.cat === cat);
      if (!ms.length) continue;
      list.append(el('div', { class: 'cat' }, `${cat}（${ms.length}）`));
      for (const m of ms) {
        list.append(el('button', { type: 'button', 'aria-current': m.id === moveId ? 'true' : null, onclick: () => { close(); onPick(m.id, m.ch); } },
          el('span', { class: 'nm' }, m.name),
          el('span', { class: 'nums' }, '発生 ', renderCell('startup', m), '　ガード ', renderCell('guard', m), '　ヒット ', renderCell('hit', m)),
          renderCommand(m)));
      }
    }
  }
  chSel.addEventListener('change', () => { ch = chSel.value; draw(); });
  q.addEventListener('input', draw);
  draw();
  const d = openDialog({ title, cls: 'mpick', body: [el('div', { class: 'row' }, chSel, q), list] });
  close = d.close;
  setTimeout(() => { (moveId ? list.querySelector('[aria-current]') : null)?.scrollIntoView?.({ block: 'center' }); q.focus(); }, 0);
  return d;
}

// Button that shows the picked move and opens the picker.
export function movePickButton({ moveId, placeholder = '技を選ぶ', label, onPick, charId, cats }) {
  const m = moveId ? App.byId[moveId] : null;
  const b = el('button', { type: 'button', class: 'btn pickbtn caret', 'aria-label': `${label}：${m ? charName(m.ch) + ' ' + m.name : '未選択'}`, 'aria-haspopup': 'dialog' },
    el('span', { class: 'pk' }, m ? [el('small', {}, charName(m.ch)), m.name] : placeholder));
  b.addEventListener('click', () => openMovePicker({ title: label, charId: m ? m.ch : charId, moveId, onPick, cats }));
  return b;
}
