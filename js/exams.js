/* Tab "Exams": the countdown, and the form of an exam. */
/* imports (written by dev/check.mjs) */
import { cardStats, decksOf } from './cards.js';
import { S, byDate, courseIds, cst, d2n, esc, fmtD, list, ofCourse, plural, postponed, r1, subj, today, todayN } from './core.js';
import { subjField } from './courses.js';
import { extend } from './extend.js';
import { statsOf, subjectStats } from './plan.js';
import { area, chip, editor, field, inp, pct } from './ui.js';
function draw() {
  const t = todayN(), stats = subjectStats(), all = list('exams').sort(byDate), past = e => d2n(e.date) < t;
  const card = e => {
    const left = d2n(e.date) - t, off = left < 0 || postponed(e), h = statsOf(stats, e.subject).actual, tp = ofCourse('topics', e.subject);
    const goal = e.effortText || (e.effortH ? e.effortH + ' h' : '');
    return `<button class="ex ${off ? 'past' : ''}" style="${cst(e.subject)}" data-act="exam" data-id="${esc(e.id)}"><span class="tm">${postponed(e) ? 'Later' : off ? 'Done' : 'T−' + left}<small>${off ? '' : 'days'}</small></span><span class="nm">${esc(subj(e.subject).name)}</span>${chip(e.subject)}<span class="sb">${fmtD(e.date)}, ${esc(e.time || 'time not set')}${e.status ? ' · ' + esc(e.status) : ''}</span>
    <span class="br"><span class="bar" style="display:block"><i style="width:${pct(h, e.effortH)}%"></i></span><span class="barlab"><span>${goal ? `${r1(h)} of ${esc(goal)}` : `${r1(h)} h studied`}${tp.length ? ` · ${tp.filter(x => x.status === 'done').length}/${tp.length} topics` : ''}</span></span>${e.notes ? `<span class="sb" style="display:block;margin-top:3px">${esc(e.notes)}</span>` : ''}</span></button>`;
  };
  const link = id => {
    const c = cardStats(decksOf(id)), files = ofCourse('materials', id).length;
    return `<button class="substrip" data-act="subject" data-id="${esc(id)}"><span>${c.decks ? `Flashcards${c.due ? ` · <b>${c.due} due</b>` : ''}${c.total ? ` · ${c.pct}% known` : ''}` : `Study ${esc(subj(id).code)}${files ? ` · ${plural(files, 'file')}` : ''}`}</span><span class="substrip-go">Open ▸</span></button>`;
  };
  const group = test => all.filter(test).map(e => `<div class="exwrap">${card(e)}${link(e.subject)}</div>`).join('');
  const none = courseIds().filter(i => !all.some(e => e.subject === i));
  return `<div class="stack"><div class="sechead"><h2 style="font-size:17px">Countdown</h2><span class="ctx-a"><button class="ib" data-act="newcourse">+ Course</button><button class="ib" data-act="newexam">+ Exam</button></span></div>${group(e => !postponed(e) && !past(e))}${group(postponed)}${group(e => !postponed(e) && past(e))}${none.length ? `<section class="sec"><h2>Courses without an exam</h2>${none.map(i => `<button class="row" data-act="subject" data-id="${esc(i)}">${chip(i)}<span class="grow"><span class="t">${esc(subj(i).name)}</span></span><span class="substrip-go">Open ▸</span></button>`).join('')}</section>` : ''}</div>`;
}
function examSheet(id, subject) {
  const e = id ? S.exams[id] : { subject, date: today(), durationMin: 90 };
  if (!e) return;
  editor({
    col: 'exams', id, prefix: 'e', title: id ? `${subj(e.subject).code} exam` : 'New exam',
    body: subjField(e.subject) + `<div class="three">${field('Date', inp('date', e.date, 'date', 'required'))}${field('Time', inp('time', e.time, 'time'))}${field('Minutes', inp('durationMin', e.durationMin, 'number', 'min="0"'))}</div>` + field('Status', inp('status', e.status)) + field('Effort target (h)', inp('effortH', e.effortH, 'number', 'min="0"')) + field('Notes', area('notes', e.notes)),
    read: (f, old) => {
      const next = { ...old, subject: f.subject, date: f.date, time: f.time || null, durationMin: f.durationMin ? Number(f.durationMin) : null, status: f.status.trim(), effortH: f.effortH ? Number(f.effortH) : null, notes: f.notes.trim() };
      if (next.effortH !== e.effortH) delete next.effortText;
      return next;
    },
    what: x => `${subj(x.subject).code} exam (${fmtD(x.date)}${x.time ? ' ' + x.time : ''})`
  });
}
extend({ views: { exams: { label: 'Exams', at: 40, draw } }, actions: { exam: d => examSheet(d.id), newexam: d => examSheet(null, d.sub) } });
