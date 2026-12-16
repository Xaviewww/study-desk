/* Building blocks of the screens. Text from the user or the database always goes through esc() first. */
/* imports (written by dev/check.mjs) */
import { $, DAY, S, clone, cst, esc, subj, uid } from './core.js';
import { takeNewCourse } from './courses.js';
import { write } from './db.js';
export const chip = id => `<span class="chip" style="${cst(id)}">${esc(subj(id).code)}</span>`;
export const empty = text => `<div class="empty">${text}</div>`;
export const alertRow = (a, attrs = '') => `<div class="alert ${a.lvl}"${attrs}><span class="k">${esc(a.key)}</span><span>${esc(a.text)}</span></div>`;
export const pct = (n, of) => (of ? Math.min(100, (n / of) * 100) : 0);

/* ---------- messages ---------- */
let toastT;
export function toast(msg, withUndo) {
  clearTimeout(toastT);
  $('#toastRoot').innerHTML = `<div id="toast" role="status"><span>${esc(msg)}</span>${withUndo ? '<button data-act="undo">Undo</button>' : ''}</div>`;
  toastT = setTimeout(() => { $('#toastRoot').innerHTML = '' }, withUndo ? 6000 : 3500);
}

/* ---------- sheets: the small window for forms and questions ---------- */
export const closeSheet = () => { $('#sheetRoot').innerHTML = '' };
/* save(values) runs on submit; without it there is no Save button. A course chosen as "+ New course" is created first.
   opt: submit (label of Save), buttons (more buttons, as HTML), remove (runs on Delete; no button without it). */
export function sheet(title, body, save, { submit = 'Save', buttons = '', remove } = {}) {
  $('#sheetRoot').innerHTML = `<div id="shade"><form class="sheet" id="sf" autocomplete="off"><h2>${esc(title)}</h2>${body}<div class="acts">${save ? `<button class="btn pri grow" type="submit">${submit}</button>` : ''}${buttons}${remove ? '<button class="btn dan" type="button" data-do="delete">Delete</button>' : ''}<button class="btn" type="button" data-act="close">Close</button></div></form></div>`;
  $('#sf').addEventListener('submit', e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    if (save && takeNewCourse(f)) save(f);
  });
  $('#shade').addEventListener('pointerdown', e => { if (e.target.id === 'shade') closeSheet() });
  if (remove) on('delete', remove);
}
/* A button of the open sheet: on('name', …) answers <button data-do="name">. */
export const on = (name, f) => document.querySelectorAll(`#sheetRoot [data-do="${name}"]`).forEach(b => { b.onclick = () => f(b) });
/* A question with one answer. */
export function ask(title, html, label, yes, { danger = true, cancel } = {}) {
  sheet(title, `<div>${html}</div>`, null, { buttons: `<button class="btn ${danger ? 'dan' : 'pri'} grow" type="button" data-do="yes">${label}</button>` });
  on('yes', () => { closeSheet(); yes() });
  if (cancel) $('#sheetRoot [data-act="close"]').addEventListener('click', cancel);
}
/* The form of one record: adds, edits and deletes it, with Undo.
   read(values, copy of the old record) returns the new one, or nothing when a value is wrong (say so with toast).
   what(record) names it in the history: "Added exam …". */
export function editor({ col, id, prefix, title, body, read, what, remove, after }) {
  const old = id && S[col][id];
  sheet(title, body, f => {
    const next = read(f, clone(old) || {});
    if (!next) return;
    closeSheet();
    write(col, id || uid(prefix), next, `${id ? 'Edited' : 'Added'} ${what(next)}`);
    toast('Saved.', true);
  }, { remove: id && (remove || (() => { closeSheet(); write(col, id, null, `Deleted ${what(old)}`); toast('Deleted.', true) })) });
  if (after) after();
}
/* Shows the broken planning rules and lets the change through anyway. */
export function guarded(warns, go, cancel) {
  if (!warns.length) return go(false);
  ask('Check this change', `<div class="sec">${warns.map(w => alertRow({ lvl: 'warn', key: 'Rule', text: w.text })).join('')}</div>`, 'Keep it anyway', () => go(true), { danger: false, cancel });
}
export const field = (l, h) => `<label class="f"><span class="lab">${l}</span>${h}</label>`;
export const inp = (n, v, t = 'text', x = '') => `<input id="f-${n}" name="${n}" type="${t}" value="${esc(v ?? '')}" ${x}>`;
export const area = (n, v) => `<textarea id="f-${n}" name="${n}">${esc(v ?? '')}</textarea>`;
export const sel = (n, opts, v) => `<select id="f-${n}" name="${n}">${opts.map(([k, l]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
export const weekdaySel = v => sel('weekday', DAY.map((d, i) => [String(i + 1), d]), String(v));
/* iPhone and iPad grey out file types they don't know, such as .apkg, so there any file can be picked and is checked afterwards. */
const APPLE_TOUCH = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1);
/* A place to choose or drop files. take(files) gets an array. */
export const dropField = (id, title, note, types, multiple) => `<label class="drop"><input type="file" id="${id}"${multiple ? ' multiple' : ''}${APPLE_TOUCH ? '' : ` accept="${types}"`}><b>${title}</b><span class="note">${note}</span></label>`;
export function bindDrop(id, take) {
  const i = $('#' + id), d = i.parentElement;
  i.onchange = () => { const l = [...i.files]; if (l.length) take(l); i.value = '' };
  d.ondragover = e => { e.preventDefault(); d.classList.add('over') };
  d.ondragleave = () => d.classList.remove('over');
  d.ondrop = e => { e.preventDefault(); e.stopPropagation(); d.classList.remove('over'); take([...e.dataTransfer.files]) };
}

/* ---------- the full-screen layer: reader, summary, create. It sits above the page, so live updates don't redraw it. ---------- */
/* What is open now, or null. It may hold: ctl (AbortController), io and ro (observers), pdf, closed() and after(). */
export let R = null;
export function openLayer(layer, label, bar, body = '') {
  dropReader();
  R = layer;
  $('#app').inert = true;
  $('#readerRoot').innerHTML = `<div id="reader" role="dialog" aria-modal="true" aria-label="${esc(label)}"><div class="rd-bar">${bar}</div><div class="rd-body" id="rd-body" tabindex="0">${body}</div></div>`;
  $('#rd-x').onclick = closeReader;
  return layer;
}
export function dropReader() {
  const r = R;
  if (!r) return;
  R = null;
  if (r.ctl) r.ctl.abort();
  if (r.io) r.io.disconnect();
  if (r.ro) r.ro.disconnect();
  if (r.pdf) r.pdf.destroy();
  $('#readerRoot').innerHTML = '';
  $('#app').inert = false;
  const b = r.id && $(`[data-act="file"][data-id="${r.id}"]`);
  if (b) b.focus();
}
export function closeReader() {
  const r = R;
  if (!r) return;
  dropReader();
  if (r.closed) r.closed();
  if (r.after) r.after();
}

/* ---------- formulas ---------- */
/* KaTeX is loaded the first time a formula is shown. Without it, the source text stays readable. */
let texLib = null;
export function drawTex(box) {
  const els = [...box.querySelectorAll('.tex,.texi')].filter(e => !e.querySelector('.katex'));
  if (!els.length) return;
  const draw = K => els.forEach(e => {
    const t = e.textContent;
    try { K.render(t, e, { displayMode: e.classList.contains('tex'), throwOnError: true, trust: false, maxSize: 20, maxExpand: 200 }); e.setAttribute('aria-label', t) } catch (x) { e.textContent = t }
  });
  if (window.katex) return draw(window.katex);
  texLib = texLib || new Promise((ok, no) => {
    const u = p => new URL('../vendor/katex/' + p, import.meta.url).href, l = document.createElement('link'), s = document.createElement('script');
    l.rel = 'stylesheet'; l.href = u('katex.min.css'); s.src = u('katex.min.js');
    s.onload = () => ok(window.katex); s.onerror = () => { texLib = null; no() };
    document.head.append(l, s);
  });
  return texLib.then(draw, () => {});
}
