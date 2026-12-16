/* Tab "Week": the timetable, with drag and resize. */
/* imports (written by dev/check.mjs) */
import { blockSheet } from './blocks.js';
import { $, DAY, MON, S, V, clone, cst, d2n, esc, fmtD, hm, isoWeek, list, mins, n2d, nowM, numbers, r1, settings, subj, todayN, wd0, wkStart } from './core.js';
import { write } from './db.js';
import { extend, run } from './extend.js';
import { go, render } from './nav.js';
import { alerts, isMarked, occurrences, placementWarnings, weekHours } from './plan.js';
import { alertRow, guarded, toast } from './ui.js';
const T0 = 8 * 60, T1 = 22 * 60, PXMIN = 0.62; /* first and last minute shown */
let PX = PXMIN; /* pixels per minute: grows so the week fills the window */
const clamp = m => Math.max(T0, Math.min(T1, m));
const snap = m => Math.round(m / 15) * 15;

function fitWeek() {
  const g = $('#grid'), b = $('#view');
  if (!g || V.drag) return false;
  const other = g.getBoundingClientRect().top - b.getBoundingClientRect().top + b.scrollTop + parseFloat(getComputedStyle(b).paddingBottom) + 2;
  const px = Math.max(b.clientWidth >= 640 ? 0.5 : PXMIN, Math.floor(((b.clientHeight - other) / (T1 - T0)) * 1000) / 1000);
  if (Math.abs(px - PX) < 0.002) return false;
  PX = px;
  return true;
}
/* Puts events that overlap side by side. */
function lanes(evs) {
  evs.sort((a, b) => a.s - b.s || b.e - a.e);
  const ends = [];
  for (const e of evs) {
    let i = ends.findIndex(x => x <= e.s);
    if (i < 0) i = ends.length;
    ends[i] = e.e;
    e.lane = i;
  }
  for (const e of evs) e.n = 1 + Math.max(...evs.filter(o => o.s < e.e && o.e > e.s).map(o => o.lane));
}
const MARK = { done: '✓', partial: '½', skipped: '✕' };
/* What is on one day, as {s, e: minutes, kind, id, subject, text, cls, data, inner}. */
function eventsOf(n) {
  const d = n2d(n);
  return [
    ...list('blocks').filter(b => b.date === d).map(b => ({ s: mins(b.start), e: mins(b.end), kind: 'block', id: b.id, subject: b.subject, text: b.topic, cls: isMarked(b) ? b.status : '', inner: `${MARK[b.status] ? `<i class="mk">${MARK[b.status]}</i>` : ''}<div class="rz"></div>` })),
    ...occurrences(n).map(o => ({ s: mins(o.start), e: mins(o.end), kind: 'class', id: o.cls.id, subject: o.cls.subject, text: o.cls.title, cls: 'class', data: ` data-d="${n}" data-from="${o.from ? d2n(o.from) : ''}"` })),
    ...list('exams').filter(e => e.date === d && e.time).map(e => ({ s: mins(e.time), e: mins(e.time) + (e.durationMin || 90), kind: 'exam', id: e.id, subject: e.subject, text: 'Exam', cls: 'exam' }))
  ];
}
function draw() {
  const ws = V.week, t = todayN(), days = numbers(ws, ws + 6), y = m => (m - T0) * PX, coms = list('commitments'), high = (T1 - T0) * PX;
  const head = days.map(n => `<button class="${n === t ? 'today' : ''}" data-act="openday" data-n="${n}">${DAY[wd0(n)]}<b>${new Date(n * 864e5).getUTCDate()}</b></button>`).join('');
  const allday = days.map(n => {
    const d = n2d(n);
    return `<div>${list('exams').filter(e => e.date === d && !e.time).map(e => `<button class="pill" style="${cst(e.subject)}" data-act="open" data-kind="exam" data-id="${esc(e.id)}" title="${esc(subj(e.subject).name)} exam, time not set">${esc(subj(e.subject).code)}</button>`).join('')}${list('milestones').filter(m => m.date === d || (m.endDate && d > m.date && d <= m.endDate)).map(m => `<button class="pill ms ${m.status === 'done' ? 'done' : ''}" data-act="ms" data-id="${esc(m.id)}" title="${esc(m.title)}">◆ ${esc(m.short || m.title)}</button>`).join('')}</div>`;
  }).join('');
  let axis = '';
  for (let h = T0 / 60; h < T1 / 60; h += 2) axis += `<span style="top:${y(h * 60)}px">${h}</span>`;
  const band = (cls, a, b, text = '') => `<div class="band ${cls}" style="top:${y(a)}px;height:${(b - a) * PX}px">${text}</div>`;
  const cols = days.map(n => {
    const iso = wd0(n) + 1, evs = eventsOf(n);
    const bands = (settings().studyHours || []).filter(w => (w.weekdays || []).includes(iso)).map(w => band('study', clamp(mins(w.start)), clamp(mins(w.end)))).join('')
      + coms.filter(c => c.weekday === iso).map(c => (c.kind === 'rest' ? band('rest', T0, T1) : band(esc(c.kind), clamp(mins(c.start)), clamp(mins(c.end)), c.kind === 'sport' ? 'Sport' : ''))).join('');
    lanes(evs);
    const html = evs.map(e => {
      const w = 100 / e.n, h = Math.max(16, (clamp(e.e) - clamp(e.s)) * PX);
      return `<div class="ev ${esc(e.cls)}" style="${cst(e.subject)};top:${y(clamp(e.s))}px;height:${h}px;left:calc(${e.lane * w}% + 1px);width:calc(${w}% - 2px)" data-kind="${e.kind}" data-id="${esc(e.id)}"${e.data || ''} tabindex="0"><b>${esc(subj(e.subject).code)}</b><span>${esc(e.text)}</span>${e.inner || ''}</div>`;
    }).join('');
    return `<div class="col ${n === t ? 'today' : ''}" data-n="${n}" style="height:${high}px;--hh:${PX * 60}px">${bands}${html}</div>`;
  }).join('');
  const a = new Date(ws * 864e5), z = new Date((ws + 6) * 864e5);
  const label = `${a.getUTCDate()}${a.getUTCMonth() !== z.getUTCMonth() ? ' ' + MON[a.getUTCMonth()] : ''}–${z.getUTCDate()} ${MON[z.getUTCMonth()]}`;
  return `<div class="wkbar"><button class="ib" data-act="wk" data-n="-1" aria-label="Previous week">‹</button><button class="ib" data-act="wk" data-n="0">Now</button><button class="ib" data-act="wk" data-n="1" aria-label="Next week">›</button><span class="ttl">${label}<span>W${isoWeek(ws)} · ${r1(weekHours(ws))} h</span></span><button class="ib" data-act="add">+ Add</button></div>
  ${alerts().filter(x => x.week === ws).map(x => alertRow(x, ' style="margin-bottom:6px"')).join('')}
  <div class="wk"><div class="wkh"><span></span>${head}</div><div class="wka"><div></div>${allday}</div><div class="wkb" id="grid"><div class="ax" style="height:${high}px">${axis}</div>${cols}</div></div>`;
}
/* The red line of the current time. */
function placeNow() {
  const c = $(`.col[data-n="${todayN()}"]`), m = nowM();
  if (c && m >= T0 && m <= T1) c.insertAdjacentHTML('beforeend', `<div class="nowl" style="top:${(m - T0) * PX}px"></div>`);
}

extend({
  views: { week: { label: 'Week', at: 20, draw, after: (box, redraw) => { if (fitWeek()) redraw(); placeNow() } } },
  actions: {
    wk: d => { V.week = +d.n ? V.week + 7 * d.n : wkStart(todayN()); render(); $('#view').scrollTop = 0 },
    goweek: d => { V.week = +d.w; go('week') }
  }
});
new ResizeObserver(() => { if (V.view === 'week' && !V.drag && fitWeek()) render() }).observe($('#view'));

/* ---------- clicks: an event opens its course, a free slot adds a block ---------- */
let justDragged = false;
document.addEventListener('click', e => { if (justDragged) { justDragged = false; e.stopPropagation() } }, true);
document.addEventListener('click', e => {
  if (e.target.closest('[data-act]')) return;
  const ev = e.target.closest('.ev'), col = e.target.closest('.col');
  if (ev) return run('open', ev.dataset);
  if (col) { const m = snap((e.clientY - col.getBoundingClientRect().top) / PX + T0 - 45); blockSheet(null, { date: n2d(+col.dataset.n), start: hm(m), end: hm(Math.min(T1, m + 90)) }) }
});

/* ---------- drag and resize. With a finger: hold first, so scrolling still works. ---------- */
let press = null, hold = null, from = null; /* press: waiting for the mouse to move; hold: timer of a finger that went down at `from` */
const letGo = () => { press = null; clearTimeout(hold); hold = null };
function beginDrag(p) {
  const { kind, id } = p.el.dataset, day = +p.el.closest('.col').dataset.n, b = S.blocks[id];
  const s = kind === 'block' ? mins(b.start) : T0 + parseFloat(p.el.style.top) / PX, e = kind === 'block' ? mins(b.end) : s + p.el.offsetHeight / PX;
  V.drag = { ...p, kind, id, s, e, ns: s, ne: e, day, nday: day, moved: false };
  p.el.classList.add('drag');
}
function dragMove(x, y) {
  const D = V.drag, dy = (y - D.y0) / PX, len = D.e - D.s;
  if (Math.abs(y - D.y0) > 3 || Math.abs(x - D.x0) > 3) D.moved = true;
  if (D.resize) { D.ne = Math.min(T1, Math.max(D.s + 15, snap(D.e + dy))); D.el.style.height = (D.ne - D.s) * PX + 'px'; return }
  D.ns = Math.max(T0, Math.min(T1 - len, snap(D.s + dy)));
  D.ne = D.ns + len;
  D.el.style.top = (D.ns - T0) * PX + 'px';
  const over = document.elementsFromPoint(x, y).find(c => c.classList.contains('col'));
  if (over && +over.dataset.n !== D.nday) { D.nday = +over.dataset.n; D.el.style.left = '1px'; D.el.style.width = 'calc(100% - 2px)'; over.appendChild(D.el) }
}
function endDrag() {
  const D = V.drag;
  if (!D) return;
  V.drag = null;
  V.pending = false;
  D.el.classList.remove('drag');
  if (D.moved) { justDragged = true; setTimeout(() => { justDragged = false }, 300) }
  if (!D.moved || (D.ns === D.s && D.ne === D.e && D.nday === D.day)) return render();
  const time = { start: hm(D.ns), end: hm(D.ne) }, to = n2d(D.nday);
  if (D.kind === 'block') {
    const next = { ...clone(S.blocks[D.id]), date: to, ...time, plannedH: (D.ne - D.ns) / 60 };
    guarded(placementWarnings(next, D.id), ov => {
      if (ov) next.override = true;
      write('blocks', D.id, next, `${D.resize ? 'Resized' : 'Moved'} ${subj(next.subject).code} block to ${fmtD(to)} ${time.start}–${time.end}`);
      toast('Saved.', true);
    }, render);
    render();
  } else {
    const c = clone(S.classes[D.id]), date = n2d(D.day);
    c.exceptions = [...(c.exceptions || []).filter(e => e.date !== date), { date, type: 'move', toDate: to, ...time }];
    write('classes', D.id, c, `Moved ${c.title} on ${fmtD(date)} to ${fmtD(to)} ${time.start} (this date only)`);
    toast('Moved this date only.', true);
  }
}
document.addEventListener('pointerdown', e => {
  const el = e.target.closest('.ev');
  if (!el || e.button || el.dataset.kind === 'exam' || el.dataset.from) return;
  letGo();
  const p = { el, x0: e.clientX, y0: e.clientY, resize: e.target.classList.contains('rz') };
  if (e.pointerType === 'mouse') press = p;
  else { hold = setTimeout(() => { hold = null; beginDrag(p); if (navigator.vibrate) navigator.vibrate(10) }, 320); from = p }
});
document.addEventListener('pointermove', e => {
  const far = (p, d) => Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > d;
  if (press && far(press, 3)) { beginDrag(press); press = null }
  if (V.drag) dragMove(e.clientX, e.clientY);
  else if (hold && far(from, 8)) letGo();
});
document.addEventListener('pointerup', () => { letGo(); endDrag() });
document.addEventListener('pointercancel', () => { letGo(); if (V.drag) { V.drag = null; V.pending = false; render() } });
document.addEventListener('touchmove', e => { if (V.drag) e.preventDefault() }, { passive: false });
