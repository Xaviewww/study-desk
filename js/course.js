/* The page of one course. Its blocks come from places.sections and places.tiles, so a feature can add its own. */
/* imports (written by dev/check.mjs) */
import { markBtns } from './blocks.js';
import { DAY, S, V, byDate, cst, d2n, esc, fmtD, fmtN, ofCourse, postponed, r1, subj, todayN } from './core.js';
import { extend, places } from './extend.js';
import { filesSection } from './library.js';
import { msDone, msOf, msRow } from './milestones.js';
import { backLabel, goSubject, safe } from './nav.js';
import { occurrences, statsOf, subjectStats } from './plan.js';
import { chip, empty, pct } from './ui.js';
const ITEM = { block: 'blocks', class: 'classes', exam: 'exams' };

function draw() {
  const id = V.subj, e = ofCourse('exams', id).sort(byDate)[0], t = todayN();
  const exam = !e ? `No exam scheduled. <button class="lnk" data-act="newexam" data-sub="${esc(id)}">Add one</button>` : postponed(e) ? esc(e.status) : `${d2n(e.date) >= t ? `T−${d2n(e.date) - t} days` : 'past'} · ${fmtD(e.date)} ${esc(e.time || '')}`;
  return `<div class="stack">
    <div class="wkbar"><button class="ib" data-act="back">‹ ${backLabel()}</button><span class="ttl" style="white-space:normal">${chip(id)} ${esc(subj(id).name)}</span>${id !== 'gen' && S.subjects[id] ? `<button class="ib" data-act="editcourse" data-id="${esc(id)}">Edit course</button>` : ''}</div>
    <div class="note">${exam}</div>
    ${places.sections.map(s => safe(s.draw, id)).join('')}
  </div>`;
}
/* What was clicked in the timetable, with its own tools. */
function clicked(id) {
  const c = V.ctx, x = c && S[ITEM[c.kind]][c.id];
  if (!x || x.subject !== id) return '';
  const row = (title, text, tools) => `<div class="row ctx"><div class="grow"><div class="t">${esc(title)}</div><div class="s">${esc(text)}</div></div><div class="ctx-a">${tools}</div></div>`;
  const edit = (act, l, d = '') => `<button class="ib" data-act="${act}" data-id="${esc(c.id)}"${d}>${l}</button>`;
  if (c.kind === 'block') return row(x.topic || 'Study block', `${fmtD(x.date)}, ${x.start}–${x.end}${x.note ? ' · ' + x.note : ''}`, markBtns({ id: c.id, ...x }) + edit('block', 'Edit block'));
  if (c.kind === 'exam') return row('Exam', `${fmtD(x.date)}, ${x.time || 'time not set'}${x.notes ? ' · ' + x.notes : ''}`, edit('exam', 'Edit exam'));
  const o = (c.d && occurrences(c.d).find(o => o.cls.id === c.id)) || x;
  return row(x.title, `${c.d ? fmtN(c.d) : DAY[x.weekday - 1]}, ${o.start}–${o.end}${x.location ? ' · ' + x.location : ''}`, edit('cls', 'Edit class', c.d ? ` data-d="${c.d}"` : ''));
}
/* Milestones, topics and hours, each on its own bar so none hides another. */
function progress(id) {
  const ms = msOf(id), tp = ofCourse('topics', id), e = ofCourse('exams', id)[0], h = statsOf(subjectStats(), id).actual, count = s => tp.filter(x => x.status === s).length;
  const bar = (l, n, of, t) => `<div><div class="barlab"><b>${l}</b><span>${t}</span></div><div class="bar" role="progressbar" aria-label="${l}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct(n, of))}"><i style="width:${pct(n, of)}%;${cst(id)}"></i></div></div>`;
  const done = ms.filter(m => msDone(m, id)).length, doing = count('doing');
  const bars = (ms.length ? bar('Milestones', done, ms.length, `${done} of ${ms.length}`) : '')
    + (tp.length ? bar('Topics', count('done'), tp.length, `${count('done')} of ${tp.length}${doing ? `, ${doing} in progress` : ''}`) : '')
    + (e && e.effortH ? bar('Study hours', h, e.effortH, `${r1(h)} of ${r1(e.effortH)} h`) : '');
  return bars && `<section class="sec"><h2>Progress</h2><div class="row pbars">${bars}</div></section>`;
}
function study(id) {
  const tile = ({ label, text, act, data = '' }) => `<button class="hub-tile${act ? '' : ' off'}"${act ? ` data-act="${act}" data-id="${esc(id)}" ${data}` : ' disabled'}><span class="hub-t">${label}</span><span class="hub-s">${text}</span></button>`;
  return `<section class="sec"><div class="sechead"><h2>Study</h2><span class="ctx-a"><button class="ib" data-act="addcards" data-id="${esc(id)}">+ Cards</button><button class="ib" data-act="make" data-id="${esc(id)}">+ Create from a file</button></span></div><div class="hub-grid">${places.tiles.map(t => tile(t.draw(id))).join('')}</div></section>`;
}
function milestones(id) {
  const l = msOf(id), done = l.filter(m => msDone(m, id));
  return `<section class="sec"><div class="sechead"><h2>Milestones</h2><button class="ib" data-act="newms" data-sub="${esc(id)}">+ Add</button></div>${[...l.filter(m => !done.includes(m)), ...done].map(m => msRow(m, id)).join('') || empty(`No milestones for ${esc(subj(id).code)} yet.`)}</section>`;
}
const summaries = id => { const n = ofCourse('summaries', id).length; return { label: 'Summaries', act: 'summaries', text: n ? (n === 1 ? '1 summary' : `${n} summaries`) : 'none yet · write or create one' } };

extend({
  views: { subject: { draw } },
  /* A click on anything in the timetable opens its course page; editing is one tap away there. */
  actions: { open: d => { const x = S[ITEM[d.kind]][d.id]; if (x) goSubject(x.subject, { kind: d.kind, id: d.id, d: +d.d || null }) } },
  sections: [{ at: 10, draw: clicked }, { at: 20, draw: progress }, { at: 30, draw: study }, { at: 40, draw: milestones }, { at: 50, draw: filesSection }],
  tiles: [{ at: 20, draw: summaries }, { at: 90, draw: () => ({ label: 'Exam reviews', text: 'coming soon' }) }]
});
