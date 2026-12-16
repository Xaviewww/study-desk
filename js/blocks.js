/* Study blocks and classes: their forms, and marking a block as done. */
/* imports (written by dev/check.mjs) */
import { $, DAY, S, V, clone, d2n, esc, fmtD, list, mins, n2d, r1, subj, today, uid, wd0 } from './core.js';
import { subjField } from './courses.js';
import { db, dbTry, enqueue, errText, pool, record, removeDocs, write } from './db.js';
import { extend } from './extend.js';
import { render } from './nav.js';
import { blockH, isMarked, placementWarnings, plannedH } from './plan.js';
import { area, closeSheet, editor, field, guarded, inp, on, sel, sheet, toast, weekdaySel } from './ui.js';
export const markBtns = b => `<span class="seg">${[['done', '✓'], ['partial', '½'], ['skipped', '✕']].map(([k, l]) => `<button class="${b.status === k ? 'on' : ''}" data-act="mark" data-id="${esc(b.id)}" data-s="${k}" aria-label="${k}">${l}</button>`).join('')}</span>`;
/* Pressing the same mark again clears it. */
function mark(id, status) {
  const b = S.blocks[id];
  if (!b) return;
  const name = `${subj(b.subject).code} ${fmtD(b.date)}`, save = (change, text) => { write('blocks', id, { ...clone(b), ...change }, text); toast('Saved.', true) };
  if (b.status === status) return save({ status: 'planned', actualH: null }, `Cleared status of ${name}`);
  if (status !== 'partial') return save({ status, actualH: status === 'done' ? plannedH(b) : 0 }, `Marked ${name} ${status}`);
  sheet('Partly done', field(`Hours spent (planned ${r1(plannedH(b))})`, inp('h', b.actualH ?? r1(plannedH(b) / 2), 'number', 'min="0" step="any" required')), f => { closeSheet(); save({ status, actualH: Number(f.h) }, `Marked ${name} partly done (${r1(Number(f.h))} h)`) });
}
const timesOk = (a, b) => mins(b) > mins(a) || void toast('End time must be after the start time.');

export function blockSheet(id, seed) {
  const b = id ? S.blocks[id] : { date: n2d(V.day), start: '13:30', end: '15:15', status: 'planned', ...seed };
  if (!b) return;
  const code = x => subj(x.subject).code, later = id && b.series ? list('blocks').filter(x => x.series === b.series && x.date > b.date && !isMarked(x)) : [];
  sheet(id ? 'Study block' : 'New study block',
    subjField(b.subject) + field('Topic', inp('topic', b.topic))
    + `<div class="three">${field('Date', inp('date', b.date, 'date', 'required'))}${field('Start', inp('start', b.start, 'time', 'required step="300"'))}${field('End', inp('end', b.end, 'time', 'required step="300"'))}</div>
    <div class="two">${field('Status', sel('status', [['planned', 'Planned'], ['done', 'Done'], ['partial', 'Partly done'], ['skipped', 'Skipped']], b.status || 'planned'))}${field('Actual hours', inp('actualH', b.actualH, 'number', 'min="0" step="any"'))}</div>`
    + (id ? '' : field('Repeat every week until (optional)', inp('until', '', 'date'))) + field('Notes', area('note', b.note)),
    f => {
      if (!timesOk(f.start, f.end)) return;
      const next = { ...(id ? clone(b) : {}), subject: f.subject, topic: f.topic.trim(), date: f.date, start: f.start, end: f.end, status: f.status, note: f.note.trim() }, nid = id || uid('b');
      next.plannedH = blockH(next);
      next.actualH = f.actualH !== '' ? Number(f.actualH) : f.status === 'done' ? next.plannedH : f.status === 'skipped' ? 0 : null;
      if (!id && f.until > f.date) return repeat(next, d2n(f.until));
      const moved = !id || ['date', 'start', 'end'].some(k => b[k] !== f[k]);
      guarded(moved ? placementWarnings(next, id) : [], ov => {
        if (ov) next.override = true;
        closeSheet();
        write('blocks', nid, next, `${id ? 'Edited' : 'Added'} ${code(next)} block on ${fmtD(f.date)} ${f.start}`);
        toast('Saved.', true);
      });
    },
    { buttons: later.length ? `<button class="btn dan" type="button" data-do="later">Delete this and ${later.length} later</button>` : '', remove: id && (() => { closeSheet(); write('blocks', id, null, `Deleted ${code(b)} block on ${fmtD(b.date)} ${b.start}`); toast('Deleted.', true) }) });
  on('later', () => {
    closeSheet();
    const group = uid('g'), n = later.length + 1;
    for (const x of [...later.map(x => x.id), id]) write('blocks', x, null, `Deleted ${n} weekly ${code(b)} blocks`, { group });
    toast(`${n} blocks deleted.`, true);
  });
}
/* The same block every week up to a day; they share a `series` id and one Undo. */
function repeat(first, until) {
  const all = [];
  for (let n = d2n(first.date); n <= until && all.length < 53; n += 7) all.push({ ...first, date: n2d(n) });
  const seen = new Set(), warns = all.flatMap(x => placementWarnings(x)).filter(w => !seen.has(w.text) && seen.add(w.text)).slice(0, 6);
  guarded(warns, async ov => {
    closeSheet();
    const series = uid('r'), l = all.map(x => ['blocks/' + uid('b'), { ...x, series, ...(ov ? { override: true } : {}) }]), idOf = p => p.slice(7);
    for (const [p, x] of l) S.blocks[idOf(p)] = x;
    render();
    try {
      await pool(l, ([p, x]) => dbTry(() => db.doc(p).set(x)));
      await enqueue(() => record({ action: 'create', collection: 'blocks', docId: idOf(l[0][0]), summary: `Added ${l.length} weekly ${subj(first.subject).code} blocks, ${DAY[wd0(d2n(first.date))]} ${first.start}`, before: null, after: l[0][1], docs: l.slice(1).map(x => x[0]), group: uid('g') }));
      toast(`${l.length} blocks added.`, true);
    } catch (e) {
      for (const [p] of l) delete S.blocks[idOf(p)];
      await removeDocs(l.map(x => x[0])).catch(() => {});
      render();
      toast(errText(e, 'Not saved. Check your connection and try again.'));
    }
  });
}

/* n: the day it was opened from, so that only this date can be moved or cancelled. */
function classSheet(id, n) {
  const c = id ? S.classes[id] : { weekday: n ? wd0(n) + 1 : 1, start: '10:00', end: '11:30', firstDate: today() };
  if (!c) return;
  const date = id && n ? n2d(n) : null, old = c.exceptions || [], others = old.filter(e => e.date !== date);
  const one = date ? `<div class="sec"><span class="lab">Only ${fmtD(date)}</span><div class="three">${field('Move to', inp('oneDate', date, 'date'))}${field('Start', inp('oneStart', c.start, 'time'))}${field('End', inp('oneEnd', c.end, 'time'))}</div><div class="acts"><button class="btn" type="button" data-do="move">Move this date</button><button class="btn" type="button" data-do="cancel">Cancel this date</button></div></div>` : '';
  const except = (exceptions, text) => { closeSheet(); write('classes', id, { ...clone(c), exceptions }, text); toast('Saved.', true) };
  editor({
    col: 'classes', id, prefix: 'c', title: id ? 'Class' : 'New class',
    body: one + subjField(c.subject) + field('Title', inp('title', c.title, 'text', 'required placeholder="Lecture, tutorial…"'))
      + `<div class="three">${field('Weekday', weekdaySel(c.weekday))}${field('Start', inp('start', c.start, 'time', 'required'))}${field('End', inp('end', c.end, 'time', 'required'))}</div>
      <div class="two">${field('First date', inp('firstDate', c.firstDate, 'date'))}${field('Last date', inp('lastDate', c.lastDate, 'date'))}</div>` + field('Location', inp('location', c.location))
      + old.map((e, i) => `<div class="row"><div class="grow"><div class="s">${fmtD(e.date)}: ${e.type === 'cancel' ? 'cancelled' : `moved to ${fmtD(e.toDate)} ${esc(e.start)}`}</div></div><button class="ib" type="button" data-do="restore" data-i="${i}">Restore</button></div>`).join(''),
    read: (f, was) => timesOk(f.start, f.end) && { exceptions: [], ...was, subject: f.subject, title: f.title.trim(), weekday: Number(f.weekday), start: f.start, end: f.end, firstDate: f.firstDate, lastDate: f.lastDate, location: f.location.trim() },
    what: x => `class ${x.title} (${DAY[x.weekday - 1]} ${x.start})`
  });
  on('restore', b => except(old.filter((_, i) => i !== +b.dataset.i), `Restored ${c.title} on ${fmtD(old[+b.dataset.i].date)}`));
  on('cancel', () => except([...others, { date, type: 'cancel' }], `Cancelled ${c.title} on ${fmtD(date)}`));
  on('move', () => {
    const [to, start, end] = ['oneDate', 'oneStart', 'oneEnd'].map(k => $('#f-' + k).value);
    if (!to || !start || !end) return toast('Choose a date and the times.');
    if (timesOk(start, end)) except([...others, { date, type: 'move', toDate: to, start, end }], `Moved ${c.title} from ${fmtD(date)} to ${fmtD(to)}`);
  });
}
extend({
  actions: {
    mark: d => mark(d.id, d.s),
    block: d => blockSheet(d.id), newblock: d => blockSheet(null, { date: n2d(+d.n) }),
    cls: d => classSheet(d.id, +d.d || null), newclass: d => classSheet(null, +d.n)
  }
});
