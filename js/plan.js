/* The planning rules: what is on a day, hours per course, checks when something is placed, and the warnings. */
/* imports (written by dev/check.mjs) */
import { DAY, S, byDate, d2n, fmtD, fmtN, frame, list, mins, n2d, nowM, postponed, r1, settings, subj, todayN, wd0, wkStart } from './core.js';
import { extend, places } from './extend.js';
import { alertRow } from './ui.js';
export const blockH = b => (mins(b.end) - mins(b.start)) / 60;
export const plannedH = b => b.plannedH ?? blockH(b);
export const isMarked = b => !!b.status && b.status !== 'planned';
const isPast = b => { const n = d2n(b.date), t = todayN(); return n < t || (n === t && mins(b.end) <= nowM()) };
export const unmarked = () => list('blocks').filter(b => !isMarked(b) && isPast(b)).sort(byDate);
const activeBlocks = () => list('blocks').filter(b => b.status !== 'skipped');
const sum = (l, f) => l.reduce((a, x) => a + f(x), 0);
export const hoursBetween = (a, b, blocks = activeBlocks()) => sum(blocks.filter(x => { const n = d2n(x.date); return n >= a && n < b }), blockH);
export const weekHours = ws => hoursBetween(ws, ws + 7);

/* The classes of one day, with cancelled and moved dates taken into account. */
export function occurrences(n) {
  const date = n2d(n), out = [];
  for (const c of list('classes')) {
    const ex = c.exceptions || [];
    if (c.weekday === wd0(n) + 1 && (!c.firstDate || date >= c.firstDate) && (!c.lastDate || date <= c.lastDate) && !ex.some(x => x.date === date)) out.push({ cls: c, date, start: c.start, end: c.end });
    for (const e of ex) if (e.type === 'move' && e.toDate === date) out.push({ cls: c, date, start: e.start, end: e.end, from: e.date });
  }
  return out;
}
/* Says whether something is on a day. */
function busyDays(skipBlock) {
  const days = new Set([...activeBlocks().filter(b => b.id !== skipBlock), ...list('exams')].map(x => x.date));
  return n => days.has(n2d(n)) || occurrences(n).length > 0;
}
const WEEK = [0, 1, 2, 3, 4, 5, 6];

/* What speaks against putting a block there. The person can keep it anyway. */
export function placementWarnings(b, id) {
  const out = [], add = (code, text) => out.push({ code, text }), n = d2n(b.date), day = DAY[wd0(n)], s = mins(b.start), e = mins(b.end);
  const overlaps = x => s < mins(x.end) && e > mins(x.start), coms = list('commitments').filter(c => c.weekday === wd0(n) + 1);
  for (const c of coms) {
    if (c.kind === 'rest') add('rest', `${day} is your preferred rest day.`);
    if (c.kind === 'sport' && overlaps(c)) add('sport', `This overlaps ${c.title} (${day} ${c.start}–${c.end}).`);
    if (c.kind === 'leisure' && overlaps(c)) add('leisure', `This uses protected time: ${c.title} (from ${c.start}).`);
  }
  const eve = coms.find(c => c.kind === 'leisure');
  if (eve && coms.some(c => c.kind === 'sport') && e > mins(eve.start) && !out.some(w => w.code === 'sport')) add('sport', `${day} is a sports evening.`);
  const ws = wkStart(n), busy = busyDays(id);
  if (WEEK.every(i => ws + i === n || busy(ws + i))) add('norest', `This leaves the week of ${fmtN(ws)} without a full rest day.`);
  for (const x of list('exams')) if (x.date === b.date) add('exam', `${subj(x.subject).code} exam is on this day.`);
  for (const o of activeBlocks()) if (o.id !== id && o.date === b.date && overlaps(o)) add('clash', `This overlaps your ${subj(o.subject).code} block (${o.start}–${o.end}).`);
  for (const o of occurrences(n)) if (overlaps(o)) add('clash', `This overlaps ${o.cls.title} (${o.start}–${o.end}).`);
  return out;
}

/* Hours per course: placed in the calendar, marked (planned hours of marked blocks), actual, and past blocks still to mark. */
const NONE = { placed: 0, marked: 0, actual: 0, pastUnmarked: 0 };
export function subjectStats() {
  const out = {}, slot = id => (out[id] = out[id] || { ...NONE });
  for (const b of list('blocks')) {
    const o = slot(b.subject);
    if (b.status !== 'skipped') o.placed += plannedH(b);
    if (isMarked(b)) { o.marked += plannedH(b); o.actual += b.actualH || 0 }
    else if (isPast(b)) o.pastUnmarked++;
  }
  for (const l of list('log')) if (l.hours && l.subject) slot(l.subject).actual += l.hours;
  return out;
}
export const statsOf = (stats, id) => stats[id] || NONE;
/* Done minus planned, over the marked blocks. */
export const blockGap = () => sum(list('blocks').filter(isMarked), b => (b.actualH || 0) - plannedH(b));

/* ---------- warnings ---------- */
/* Values offered for a new planner. An empty value turns its warning off. */
export const RULES = { weeklyCapacityH: 25, dayMaxH: 7, placedShortDays: 42, behindHours: 5, spikeFactor: 1.25, unevenWeekFactor: 1.4, crossWeeks: 2 };
let cache = { frame: -1 };
/* All warnings: {lvl: bad|warn|info, key: short label, text, week: Monday it is about, if any}. Worked out once per redraw. */
export function alerts() {
  if (cache.frame === frame) return cache.out;
  const out = [], blocks = activeBlocks(), t = todayN(), st = settings();
  const ctx = { out, blocks, t, st, r: st.rules || {}, stats: subjectStats(), exams: list('exams').filter(e => e.date && !postponed(e)).sort(byDate), lastDay: blocks.length ? Math.max(...blocks.map(b => d2n(b.date))) : null };
  for (const rule of places.rules) try { rule(ctx, a => out.push(a)) } catch (e) { console.error(e) }
  cache = { frame, out };
  return out;
}
function weeks({ blocks, t, r, lastDay }, warn) {
  if (lastDay == null) return;
  const cap = r.weeklyCapacityH, all = [], busy = busyDays();
  for (let w = wkStart(t); w <= lastDay; w += 7) all.push({ w, h: hoursBetween(w, w + 7, blocks) });
  const used = all.filter(x => x.h > 0), avg = sum(used, x => x.h) / (used.length || 1);
  for (const { w, h } of all) {
    const say = (key, text) => warn({ lvl: 'warn', key, text, week: w });
    if (cap && h > cap) say('Load', `Week of ${fmtN(w)} has ${r1(h)} h planned, above your ${cap} h capacity.`);
    else if (r.unevenWeekFactor && used.length > 2 && h > avg * r.unevenWeekFactor) say('Uneven', `Week of ${fmtN(w)} has ${r1(h)} h planned, against an average of ${r1(avg)} h.`);
    if (WEEK.every(i => busy(w + i))) say('Rest', `Week of ${fmtN(w)} has no full rest day.`);
    if (r.dayMaxH) for (const i of WEEK) { const d = hoursBetween(w + i, w + i + 1, blocks); if (d > r.dayMaxH) say('Uneven', `${fmtN(w + i)} has ${r1(d)} h planned.`) }
  }
}
function spikes({ blocks, t, r, exams }, warn) {
  if (r.spikeFactor && blocks.length) for (const e of exams) {
    const n = d2n(e.date), last = hoursBetween(n - 7, n, blocks), before = hoursBetween(n - 35, n - 7, blocks) / 4;
    if (n >= t && before > 0 && last > before * r.spikeFactor) warn({ lvl: 'warn', key: 'Spike', text: `The 7 days before ${subj(e.subject).code} have ${r1(last)} h planned, against ${r1(before)} h a week before that.`, week: wkStart(n - 7) });
  }
}
function thin({ t, r, exams, stats }, warn) {
  if (r.placedShortDays) for (const e of exams) {
    const left = d2n(e.date) - t, o = statsOf(stats, e.subject), have = o.placed + o.actual;
    if (left >= 0 && left <= r.placedShortDays && e.effortH && have < e.effortH / 2) warn({ lvl: 'warn', key: 'Thin', text: `${subj(e.subject).code} has ${r1(have)} h placed or done of ${e.effortText || e.effortH + ' h'}, with ${left} days to the exam.` });
  }
}
function behind({ st, r, stats, out }, warn) {
  const bad = text => warn({ lvl: 'bad', key: 'Behind', text });
  if (r.behindHours) for (const [id, o] of Object.entries(stats)) if (o.marked - o.actual >= r.behindHours) bad(`${subj(id).code} is ${r1(o.marked - o.actual)} h behind.`);
  const last = r.crossWeeks ? list('reviews').sort((a, b) => (b.week || '').localeCompare(a.week || '')).slice(0, r.crossWeeks) : [];
  if (last.length && last.length === r.crossWeeks) for (const id of Object.keys(S.subjects)) if (last.every(v => (v.marks || {})[id] === 'no')) bad(`${subj(id).code} was marked ✗ ${r.crossWeeks} weeks running.`);
  if (out.some(a => a.lvl === 'bad') && (st.contingency || []).length) warn({ lvl: 'info', key: 'Rule', text: `Contingency, first step: ${st.contingency[0]}` });
}
function overdue({ t }, warn) {
  for (const m of list('milestones')) if (m.status !== 'done' && m.date && d2n(m.date) < t) warn({ lvl: 'warn', key: 'Overdue', text: `${m.title} was due ${fmtD(m.date)}.` });
}
function horizon({ st, lastDay }, warn) {
  if (lastDay != null && st.calendarEnd && lastDay < d2n(st.calendarEnd)) warn({ lvl: 'info', key: 'Plan', text: `Study blocks are placed up to ${fmtN(lastDay)}. Later weeks have targets and milestones only.` });
}
extend({ rules: [weeks, spikes, thin, behind, overdue, horizon] });

/* The warnings as a list; max shortens it. */
export function alertList(max) {
  const a = alerts(), shown = a.slice(0, max || a.length);
  return shown.map(x => alertRow(x, x.week != null ? ` data-act="goweek" data-w="${x.week}" role="button" tabindex="0"` : '')).join('') + (a.length > shown.length ? `<button class="note" data-act="view" data-v="progress">${a.length - shown.length} more in Progress</button>` : '');
}
