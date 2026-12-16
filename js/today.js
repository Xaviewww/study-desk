/* Tab "Today": everything on one day. */
/* imports (written by dev/check.mjs) */
import { markBtns } from './blocks.js';
import { S, V, byOrder, d2n, esc, fmtD, fmtN, hasCourses, list, n2d, plural, r1, subj, todayN, wd0, wkStart } from './core.js';
import { extend } from './extend.js';
import { nextMilestone } from './milestones.js';
import { go, render } from './nav.js';
import { alertList, alerts, occurrences, plannedH, unmarked } from './plan.js';
import { chip, empty } from './ui.js';
function draw() {
  const n = V.day, date = n2d(n), week = wkStart(todayN());
  const row = (at, tag, text, act = '', after = '') => ({ at, html: `<div class="row"${act && !after ? ` ${act} role="button" tabindex="0"` : ''}>${tag}${after ? `<button class="grow" ${act}>${text}</button>${after}` : `<div class="grow">${text}</div>`}</div>` });
  const open = (kind, id, d) => `data-act="open" data-kind="${kind}" data-id="${esc(id)}"${d ? ` data-d="${d}"` : ''}`;
  const rows = [
    ...list('exams').filter(e => e.date === date).map(e => row(e.time || '', chip(e.subject), `<div class="t">Exam: ${esc(subj(e.subject).name)}</div><div class="s">${esc(e.time || 'time not set')}</div>`, open('exam', e.id))),
    ...occurrences(n).map(o => row(o.start, chip(o.cls.subject), `<div class="t">${esc(o.cls.title)}</div><div class="s">${o.start}–${o.end}${o.cls.location ? ' · ' + esc(o.cls.location) : ''}</div>`, open('class', o.cls.id, n))),
    ...list('blocks').filter(b => b.date === date).map(b => row(b.start, chip(b.subject), `<div class="t ${b.status === 'skipped' ? 'done-t' : ''}">${esc(b.topic || subj(b.subject).name)}</div><div class="s">${b.start}–${b.end}${b.actualH != null ? ` · ${r1(b.actualH)} of ${r1(plannedH(b))} h` : ''}</div>`, open('block', b.id), markBtns(b))),
    ...list('commitments').filter(c => c.weekday === wd0(n) + 1 && c.kind === 'sport').map(c => row(c.start, '<span class="chip">Sport</span>', `<div class="t">${esc(c.title)}</div><div class="s">${c.start}–${c.end}</div>`))
  ].sort((a, b) => a.at.localeCompare(b.at)).map(r => r.html).join('');
  const ms = nextMilestone(), todo = unmarked().length;
  const next = list('topics').filter(x => x.status === 'doing').sort(byOrder).map(x => `<div class="row">${chip(x.subject)}<div class="grow"><div class="t">${esc(x.title)}</div>${x.note ? `<div class="s">${esc(x.note)}</div>` : ''}</div></div>`).join('')
    + (ms ? `<div class="row"><span class="chip">Next</span><button class="grow" data-act="ms" data-id="${esc(ms.id)}"><div class="t">${esc(ms.title)}</div><div class="s">${fmtD(ms.date)}</div></button></div>` : '');
  return `<div class="stack">
    <div class="wkbar"><button class="ib" data-act="day" data-n="-1" aria-label="Previous day">‹</button><button class="ib" data-act="day" data-n="0">Today</button><button class="ib" data-act="day" data-n="1" aria-label="Next day">›</button><span class="ttl">${fmtN(n)}</span><button class="ib" data-act="add">+ Add</button></div>
    ${wd0(todayN()) >= 4 && !S.reviews[n2d(week)] && hasCourses() ? '<button class="btn pri" data-act="review">Do this week’s Friday review</button>' : ''}
    <section class="sec"><h2>On the menu</h2>${rows || empty('Nothing planned on this day.')}</section>
    ${todo ? `<button class="alert info" data-act="unmarked"><span class="k">Mark</span><span>${plural(todo, 'past block')} still to mark as done, partly done or skipped.</span></button>` : ''}
    <section class="sec"><h2>Next tasks</h2>${next || empty('No topic is in progress.')}</section>
    ${alerts().length ? `<section class="sec"><h2>Watch</h2>${alertList(3)}</section>` : ''}
  </div>`;
}
extend({
  views: { today: { label: 'Today', at: 10, draw } },
  actions: {
    day: d => { V.day = +d.n ? V.day + +d.n : todayN(); render() },
    openday: d => { V.day = +d.n; go('today') },
    unmarked: () => { const b = unmarked()[0]; if (b) { V.day = d2n(b.date); go('today') } }
  }
});
