/* Forms that shape the semester: courses, the first start, planner settings and plans for a period. */
/* imports (written by dev/check.mjs) */
import { $, DAY, S, clone, esc, fmtD, isLink, list, mins, numbers, plural, settings, today, uid } from './core.js';
import { COLORS, freeColor, makeCourse, makeExam, suggestCode } from './courses.js';
import { countText, wipe } from './data.js';
import { forgetUndo, noteHistory, write } from './db.js';
import { extend } from './extend.js';
import { go, goSubject, render } from './nav.js';
import { RULES } from './plan.js';
import { COLS, SCHEMA } from './schema.js';
import { area, ask, closeSheet, editor, field, inp, sel, sheet, toast } from './ui.js';
function courseSheet(id) {
  const c = id ? S.subjects[id] : { color: freeColor() };
  if (!c) return;
  sheet(id ? 'Course' : 'New course', `${field('Name', inp('name', c.name, 'text', 'required'))}${field('Short code, shown in the calendar', inp('code', c.code, 'text', 'maxlength="10" placeholder="FM II"'))}
    <fieldset class="mk-set"><legend class="lab">Colour</legend><div class="swatches">${[...new Set([...COLORS, c.color])].map(x => `<label style="--c:${esc(x)}"><input type="radio" name="color" value="${esc(x)}"${x === c.color ? ' checked' : ''} aria-label="Colour ${esc(x)}"></label>`).join('')}</div></fieldset>
    ${id ? '' : `<div class="two">${field('Exam date (optional)', inp('date', '', 'date'))}${field('Exam time (optional)', inp('time', '', 'time'))}</div>${field('Hours you want to study for it (optional)', inp('effortH', '', 'number', 'min="0"'))}`}`, f => {
    const name = f.name.trim(), code = f.code.trim();
    if (!name) return;
    closeSheet();
    if (id) { write('subjects', id, { ...clone(c), name, code: code || suggestCode(name), color: f.color }, `Edited course ${name}`); toast('Saved.', true); return }
    const group = uid('g'), n = makeCourse({ name, code, color: f.color }, group);
    if (f.date) makeExam(n, f, group);
    goSubject(n);
    toast(`Added ${name}.`, true);
  }, { remove: id && (() => deleteCourse(id, c)) });
}
function deleteCourse(id, c) {
  const mine = Object.fromEntries(COLS.filter(k => SCHEMA[k].course).map(k => [k, Object.fromEntries(Object.entries(S[k]).filter(([, d]) => d.subject === id))])), has = countText(mine);
  ask(`Delete ${c.name}?`, `${has ? `This also deletes ${esc(has)}. ` : ''}It can’t be undone. Milestones stay.`, 'Delete course', async () => {
    go('exams');
    toast(`Deleting ${c.name}…`);
    try {
      await wipe((k, i, d) => (SCHEMA[k].course ? d.subject === id : k === 'subjects' ? i === id : k === 'cardstate' && (S.cards[i] || {}).subject === id));
      forgetUndo(h => (h.before || h.after || {}).subject === id || (h.collection === 'subjects' && h.docId === id));
      noteHistory(`Deleted course ${c.name}`);
      toast(`${c.name} is deleted.`);
    } catch (e) { toast('Not fully deleted: check your connection and delete the course again.') }
    render();
  });
}

/* First start: the courses, then the week. */
function setupSheet() {
  let rows = 0;
  const row = () => { const i = rows++; return `<div class="setrow">${field(`Course ${i + 1}`, inp('n' + i, '', 'text', i ? '' : 'placeholder="Fluid Mechanics II"'))}${field('Exam date', inp('d' + i, '', 'date'))}</div>` };
  sheet('Your courses', `<div class="note">Leave the date empty if you don’t know it yet. You can change everything later.</div><div id="setrows" class="sec">${row() + row() + row() + row()}</div><button class="btn" type="button" id="setmore">+ Another course</button>`, f => {
    const l = numbers(0, rows - 1).map(i => ({ name: f['n' + i].trim(), date: f['d' + i] })).filter(x => x.name), group = uid('g');
    if (!l.length) return toast('Write at least one course name.');
    for (const x of l) { const id = makeCourse(x, group); if (x.date) makeExam(id, x, group) }
    closeSheet();
    toast(`${plural(l.length, 'course')} added.`, true);
    plannerSheet(true);
  }, { submit: 'Continue' });
  $('#setmore').onclick = () => { $('#setrows').insertAdjacentHTML('beforeend', row()); $(`#f-n${rows - 1}`).focus() };
}

const LIMITS = { weeklyCapacityH: 'Most hours in a week', dayMaxH: 'Most hours in a day', placedShortDays: 'Days before an exam to check its hours', behindHours: 'Hours behind before a warning' };
const START_HOURS = [{ start: '10:00', end: '12:00', weekdays: [1, 2, 3, 4, 5] }, { start: '14:00', end: '17:00', weekdays: [1, 2, 3, 4, 5] }];
function plannerSheet(first) {
  const st = settings(), r = st.rules || (first ? RULES : {}), saved = st.studyHours || [], rest = list('commitments').find(c => c.kind === 'rest');
  let rows = 0;
  const hours = h => {
    const i = rows++;
    return `<div class="hrs"><div class="two">${field('From', inp('hs' + i, h.start, 'time'))}${field('To', inp('he' + i, h.end, 'time'))}</div><div class="kinds">${DAY.map((d, k) => `<label class="cpick"><input type="checkbox" name="hd${i}-${k + 1}"${(h.weekdays || []).includes(k + 1) ? ' checked' : ''}> ${d}</label>`).join('')}</div></div>`;
  };
  sheet(first ? 'Your week' : 'Planner settings', `<span class="lab">Usual study hours</span><div id="hrows" class="sec">${(first && !saved.length ? START_HOURS : saved).map(hours).join('')}</div><button class="btn" type="button" id="hmore">+ Add hours</button>
    ${field('Rest day', sel('rest', [['', 'None'], ...DAY.map((d, i) => [String(i + 1), d])], rest ? String(rest.weekday) : first ? '7' : ''))}
    ${field('Show the months until', inp('calendarEnd', st.calendarEnd, 'date'))}
    <details${first ? '' : ' open'}><summary class="lab">Warnings</summary><div class="sec"><div class="note">Leave a field empty to turn its warning off.</div><div class="two">${Object.entries(LIMITS).map(([k, l]) => field(l, inp(k, r[k], 'number', 'min="0" step="any"'))).join('')}</div><label class="tick"><input type="checkbox" name="even"${r.spikeFactor || r.unevenWeekFactor ? ' checked' : ''}> Warn about uneven weeks and a rush before exams</label></div></details>
    ${field('If I fall behind: what to cut first (one step per line)', area('contingency', (st.contingency || []).join('\n')))}${field('Link to a plan document (optional)', inp('planDocUrl', st.planDocUrl, 'url', 'placeholder="https://"'))}`, f => {
    const studyHours = numbers(0, rows - 1).map(i => ({ start: f['hs' + i], end: f['he' + i], weekdays: numbers(1, 7).filter(k => f[`hd${i}-${k}`]) })).filter(h => h.start && h.end && h.weekdays.length);
    if (studyHours.some(h => mins(h.end) <= mins(h.start))) return toast('Study hours must end after they start.');
    if (f.planDocUrl && !isLink(f.planDocUrl)) return toast('The link must start with https://');
    const rules = {}, group = uid('g');
    for (const k of Object.keys(LIMITS)) if (Number(f[k]) > 0) rules[k] = Number(f[k]);
    if (f.even) for (const k of ['spikeFactor', 'unevenWeekFactor', 'crossWeeks']) rules[k] = r[k] || RULES[k];
    closeSheet();
    write('meta', 'settings', { ...clone(st), studyHours, rules, calendarEnd: f.calendarEnd || null, contingency: f.contingency.split('\n').map(x => x.trim()).filter(Boolean), planDocUrl: f.planDocUrl.trim() }, 'Changed the planner settings', { group });
    if (f.rest !== (rest ? String(rest.weekday) : '')) {
      if (f.rest) write('commitments', rest ? rest.id : uid('k'), { title: 'Rest day', start: '00:00', end: '23:59', ...(rest && clone(S.commitments[rest.id])), kind: 'rest', weekday: Number(f.rest) }, `Rest day: ${DAY[f.rest - 1]}`, { group });
      else write('commitments', rest.id, null, 'Removed the rest day', { group });
    }
    toast(first ? 'Your planner is ready. Click a free slot in the week to add a study block.' : 'Saved.', !first);
    if (first) go('week');
  }, first ? { submit: 'Finish' } : {});
  $('#hmore').onclick = () => $('#hrows').insertAdjacentHTML('beforeend', hours({ weekdays: [1, 2, 3, 4, 5] }));
}

function periodSheet(id) {
  const p = id ? S.periods[id] : { start: today() };
  if (!p) return;
  editor({
    col: 'periods', id, prefix: 'p', title: id ? 'Plan for a period' : 'New plan for a period',
    body: `<div class="two">${field('From', inp('start', p.start, 'date', 'required'))}${field('To', inp('end', p.end, 'date', 'required'))}</div>${field('What to focus on', area('plan', p.plan))}`,
    read: (f, old) => {
      if (f.end < f.start) return toast('The end date must be after the start date.');
      if (!f.plan.trim()) return toast('Write what to focus on.');
      return { hours: null, ...old, start: f.start, end: f.end, plan: f.plan.trim() };
    },
    what: x => `the plan from ${fmtD(x.start)}`
  });
}
extend({
  actions: {
    setup: setupSheet, planner: () => plannerSheet(), newcourse: () => courseSheet(), editcourse: d => courseSheet(d.id),
    period: d => periodSheet(d.id), newperiod: () => periodSheet()
  }
});
