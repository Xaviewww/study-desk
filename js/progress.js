/* Tab "Progress": hours, warnings, reviews, milestones, topics and the log. */
/* imports (written by dev/check.mjs) */
import { deckList } from './cards.js';
import { $, S, byOrder, clone, courseIds, d2n, esc, fmtD, fmtN, list, mins, n2d, numbers, ofCourse, plural, r1, subj, today, todayN, wkStart } from './core.js';
import { subjField, subjOpts } from './courses.js';
import { write } from './db.js';
import { extend } from './extend.js';
import { msDone, msOf, msRow, nextMilestone } from './milestones.js';
import { alertList, blockGap, plannedH, statsOf, subjectStats, unmarked } from './plan.js';
import { area, chip, closeSheet, editor, empty, field, inp, on, sel, sheet, toast } from './ui.js';
function weekChart() {
  const bl = list('blocks');
  if (!bl.length) return empty('No study blocks yet.');
  const ds = bl.map(b => d2n(b.date)), weeks = [];
  for (let w = wkStart(Math.min(...ds)); w <= Math.max(...ds); w += 7) weeks.push({ w, plan: 0, done: 0 });
  for (const b of bl) {
    const k = weeks[(wkStart(d2n(b.date)) - weeks[0].w) / 7];
    if (b.status !== 'skipped' || b.plannedH) k.plan += plannedH(b);
    k.done += b.actualH || 0;
  }
  const W = 360, H = 132, L = 22, B = 16, T = 6, top = Math.ceil(Math.max(5, ...weeks.map(x => Math.max(x.plan, x.done))) / 5) * 5;
  const y = v => T + (H - T - B) * (1 - v / top), slot = (W - L) / weeks.length, bw = Math.max(3, Math.min(9, (slot - 4) / 2)), every = Math.ceil(weeks.length / 6);
  let g = '';
  for (let v = 0; v <= top; v += top > 20 ? 10 : 5) g += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/><text x="${L - 4}" y="${y(v) + 3}" text-anchor="end" font-size="9" fill="var(--mute)">${v}</text>`;
  weeks.forEach((k, i) => {
    const x0 = L + i * slot, x = x0 + (slot - (bw * 2 + 2)) / 2, bar = (at, v, c) => `<rect x="${at}" y="${y(v)}" width="${bw}" height="${Math.max(0, y(0) - y(v))}" rx="2" fill="var(--${c})"/>`;
    g += bar(x, k.plan, 'line') + bar(x + bw + 2, k.done, 'accent') + `<rect class="hit" x="${x0}" y="0" width="${slot}" height="${H}" fill="transparent" data-tip="${fmtN(k.w)}: ${r1(k.plan)} h planned, ${r1(k.done)} h done"/>`;
    if (i % every === 0) g += `<text x="${x0 + slot / 2}" y="${H - 4}" text-anchor="middle" font-size="9" fill="var(--mute)">${fmtN(k.w).slice(4)}</text>`;
  });
  return `<div class="chart" id="chart"><div class="legend"><span><i style="background:var(--line)"></i>Planned</span><span><i style="background:var(--accent)"></i>Done</span></div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Planned and done hours per week">${g}</svg></div>`;
}
document.addEventListener('pointermove', e => {
  const c = $('#chart');
  if (!c) return;
  const h = e.target.closest('.hit'), box = c.getBoundingClientRect();
  let t = $('.tip', c);
  if (!h) { if (t) t.remove(); return }
  if (!t) { t = document.createElement('div'); t.className = 'tip'; c.append(t) }
  t.textContent = h.dataset.tip;
  t.style.left = Math.max(70, Math.min(box.width - 70, e.clientX - box.left)) + 'px';
  t.style.top = e.clientY - box.top + 'px';
});

const STATUS = [['todo', 'Not started'], ['doing', 'In progress'], ['done', 'Done']];
const topicRow = x => `<div class="row"><button class="ck ${{ done: 'on', doing: 'half' }[x.status] || ''}" data-act="ticktp" data-id="${esc(x.id)}" aria-label="Tick topic">${{ done: '✓', doing: '–' }[x.status] || ''}</button><button class="grow" data-act="tp" data-id="${esc(x.id)}"><div class="t ${x.status === 'done' ? 'done-t' : ''}">${esc(x.title)}</div>${x.note ? `<div class="s">${esc(x.note)}</div>` : ''}</button></div>`;
/* Rows under a heading per course, with how many are done. */
const group = (head, l, done, row) => `<div class="sec"><div class="sechead">${head}<span class="note">${l.filter(done).length}/${l.length}</span></div>${l.map(row).join('')}</div>`;

function draw() {
  const stats = subjectStats(), gap = blockGap(), todo = unmarked().length, done = Object.values(stats).reduce((a, o) => a + o.actual, 0), near = Math.abs(gap) < 1;
  const table = courseIds().map(id => {
    const o = statsOf(stats, id), e = ofCourse('exams', id)[0] || {};
    return `<tr><td>${chip(id)}</td><td>${r1(o.placed)}</td><td>${r1(o.actual)}</td><td>${esc(e.effortText || e.effortH || '—')}</td></tr>`;
  }).join('');
  const ms = [...courseIds(), ''].map(id => ({ id, l: msOf(id) })).filter(g => g.l.length).map(({ id, l }) => group(id ? `<button class="lab" data-act="subject" data-id="${esc(id)}">${esc(subj(id).name)} ▸</button>` : '<span class="lab">General</span>', l, m => msDone(m, id), m => msRow(m, id))).join('');
  const topics = [...new Set(list('topics').map(x => x.subject))].sort((a, b) => byOrder(subj(a), subj(b))).map(id => group(`<span class="lab">${esc(subj(id).name)}</span>`, ofCourse('topics', id).sort(byOrder), x => x.status === 'done', topicRow)).join('');
  const reviews = list('reviews').sort((a, b) => (b.week || '').localeCompare(a.week || '')).map(r => `<div class="row"><div class="grow"><div class="t">Week of ${fmtD(r.week)}: ${r1(r.hours || 0)} h, mornings ${esc(r.mornings ?? '–')}/5</div><div class="s">${esc(r.line)}</div></div></div>`).join('');
  const log = list('log').sort((a, b) => (b.date || '').localeCompare(a.date || '') || byOrder(b, a)).map(l => `<div class="row">${l.subject ? chip(l.subject) : `<span class="chip">${esc(l.label || 'Note')}</span>`}<div class="grow"><div class="t">${esc(l.done)}</div><div class="s">${esc(l.dateText || fmtD(l.date))}${l.next ? ` · Next: ${esc(l.next)}` : ''}</div></div></div>`).join('');
  const sec = (title, act, label, body, none) => `<section class="sec"><div class="sechead"><h2>${title}</h2><button class="ib" data-act="${act}">${label}</button></div>${body || empty(none)}</section>`;
  return `<div class="stack">
  <section class="sec"><div class="stat"><span class="big" style="color:var(--${near ? 'ink' : gap < 0 ? 'warn' : 'good'})">${near ? 'On plan' : `${r1(Math.abs(gap))} h ${gap < 0 ? 'behind' : 'ahead'}`}</span><span class="note">${r1(done)} h done${todo ? ` · ${plural(todo, 'past block')} not marked` : ''}</span></div>${alertList()}</section>
  <section class="sec"><h2>Planned and done, by week</h2>${weekChart()}</section>
  <section class="sec"><h2>By subject</h2><div class="tw"><table class="tbl"><thead><tr><th>Subject</th><th>Placed h</th><th>Done h</th><th>Target h</th></tr></thead><tbody>${table}</tbody></table></div></section>
  ${deckList()}
  ${sec('Friday review', 'review', 'Start', reviews, 'No reviews yet. The first one takes 30 minutes.')}
  ${sec('Milestones', 'newms', '+ Add', ms, 'No milestones yet.')}
  ${sec('Topics', 'newtp', '+ Add', topics, 'No topics yet.')}
  ${sec('Progress log', 'newlog', '+ Add', log, 'Nothing logged yet.')}
  </div>`;
}

function topicSheet(id) {
  const t = id ? S.topics[id] : { order: 1 + list('topics').length, status: 'todo' };
  if (!t) return;
  editor({
    col: 'topics', id, prefix: 't', title: id ? 'Topic' : 'New topic',
    body: subjField(t.subject) + field('Topic', inp('title', t.title, 'text', 'required')) + `<div class="two">${field('Order', inp('order', t.order, 'number'))}${field('Status', sel('status', STATUS, t.status))}</div>` + field('Notes', area('note', t.note)),
    read: (f, old) => ({ ...old, subject: f.subject, title: f.title.trim(), order: Number(f.order) || 0, status: f.status, note: f.note.trim() }),
    what: x => `topic: ${x.title}`
  });
}
/* Not started, in progress, done, and around again. */
function tickTopic(id) {
  const t = S.topics[id], [status, text] = STATUS[(STATUS.findIndex(s => s[0] === (t.status || 'todo')) + 1) % STATUS.length];
  write('topics', id, { ...clone(t), status }, `Topic ${t.title}: ${text.toLowerCase()}`);
  toast('Saved.', true);
}
function logSheet() {
  editor({
    col: 'log', prefix: 'l', title: 'Add to the log',
    body: field('Subject', sel('subject', [['', 'General'], ...subjOpts()], '')) + field('Date', inp('date', today(), 'date', 'required')) + field('What you did', area('done', '')) + field('Next', inp('next', '')) + field('Hours outside planned blocks', inp('hours', '', 'number', 'min="0" step="any"')),
    read: f => (f.done.trim() ? { subject: f.subject || null, date: f.date, done: f.done.trim(), next: f.next.trim(), hours: f.hours ? Number(f.hours) : null } : void toast('Write what you did first.')),
    what: x => `to the log: ${x.done.slice(0, 60)}`
  });
}
function reviewSheet() {
  const mon = wkStart(todayN()), id = n2d(mon), r = S.reviews[id] || {}, marks = { ...r.marks }, blocks = list('blocks').filter(b => wkStart(d2n(b.date)) === mon);
  const hours = blocks.reduce((s, b) => s + (b.actualH || 0), 0), mornings = numbers(mon, mon + 4).filter(n => blocks.some(b => b.date === n2d(n) && mins(b.start) < 720 && ['done', 'partial'].includes(b.status))).length, next = nextMilestone();
  const rows = courseIds().map(i => `<div class="row">${chip(i)}<span class="grow"></span><span class="seg">${[['yes', '✓'], ['half', '½'], ['no', '✗']].map(([k, l]) => `<button type="button" data-do="mark" data-c="${esc(i)}" data-m="${k}" class="${marks[i] === k ? 'on' : ''}">${l}</button>`).join('')}</span></div>`).join('');
  sheet(`Friday review, week of ${fmtD(id)}`, `<div class="sec">${rows}</div><div class="two">${field('Hours this week', inp('hours', r.hours ?? r1(hours), 'number', 'min="0" step="any"'))}${field('Mornings kept (of 5)', inp('mornings', r.mornings ?? mornings, 'number', 'min="0" max="5"'))}</div>` + field(next ? `Next milestone: ${esc(next.title)}, ${fmtD(next.date)}` : 'Next milestone', sel('onTrack', [['yes', 'On track'], ['no', 'Not on track']], r.onTrack || 'yes')) + field('One line for the log', inp('line', r.line)), f => {
    closeSheet();
    write('reviews', id, { week: id, marks, hours: Number(f.hours) || 0, mornings: Number(f.mornings) || 0, onTrack: f.onTrack, line: f.line.trim(), doneAt: new Date().toISOString() }, `Friday review for week of ${fmtD(id)}`);
    toast('Review saved.', true);
  });
  on('mark', b => { marks[b.dataset.c] = b.dataset.m; for (const x of b.parentElement.children) x.classList.toggle('on', x === b) });
}
extend({
  views: { progress: { label: 'Progress', at: 50, draw } },
  actions: { tp: d => topicSheet(d.id), newtp: () => topicSheet(), ticktp: d => tickTopic(d.id), newlog: logSheet, review: reviewSheet }
});
