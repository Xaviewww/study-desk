/* Milestones: which courses they belong to, their rows and their form. */
/* imports (written by dev/check.mjs) */
import { S, byDate, byOrder, clone, courseIds, d2n, esc, fmtD, list, subj, todayN } from './core.js';
import { write } from './db.js';
import { extend } from './extend.js';
import { area, editor, field, inp, sel, toast } from './ui.js';
/* Courses of a milestone: the ones chosen in its form, else those named in its title (text in brackets is ignored). */
function namesCourse(text, id) {
  const s = S.subjects[id];
  return [s.code, s.name].some(n => n && new RegExp('(^|[^\\p{L}\\p{N}])' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}])', 'u').test(text));
}
const msCourses = m => (Array.isArray(m.subjects) ? m.subjects.filter(i => S.subjects[i]) : courseIds().filter(i => namesCourse(String(m.title).replace(/\([^)]*\)/g, ' '), i)));
export const msDone = (m, sub) => m.status === 'done' || (!!sub && (m.doneFor || []).includes(sub));
/* "ASE, TAS content done; ACE all topics": on the ACE page only the ACE part is shown. */
function msText(m, sub) {
  if (!sub || msCourses(m).length < 2) return m.title;
  return String(m.title).split(/;\s*/).filter(t => namesCourse(t, sub)).join('; ') || m.title;
}
/* Milestones of a course; without one, those that belong to no course. */
export const msOf = sub => list('milestones').filter(m => (sub ? msCourses(m).includes(sub) : !msCourses(m).length)).sort((a, b) => byDate(a, b) || byOrder(a, b));
export const nextMilestone = () => list('milestones').filter(m => m.status !== 'done' && m.date).sort(byDate)[0];

export function msRow(m, sub) {
  const done = msDone(m, sub), late = !done && m.date && d2n(m.endDate || m.date) < todayN(), also = sub ? msCourses(m).filter(i => i !== sub).map(i => subj(i).code) : [];
  return `<div class="row"><button class="ck ${done ? 'on' : ''}" data-act="tickms" data-id="${esc(m.id)}" data-sub="${esc(sub || '')}" aria-pressed="${done}" aria-label="Tick ${esc(msText(m, sub))}">${done ? '✓' : ''}</button><button class="grow" data-act="ms" data-id="${esc(m.id)}"><div class="t ${done ? 'done-t' : ''}">${esc(msText(m, sub))}</div><div class="s">${late ? '<span class="warn-t">Overdue</span> · ' : ''}${m.date ? fmtD(m.date) : 'date not set'}${m.endDate ? ' – ' + fmtD(m.endDate) : ''}${also.length ? ` · shared with ${esc(also.join(', '))}` : ''}</div></button></div>`;
}
/* Ticks a milestone, or only the part of one course when several share it. */
function tickMs(id, sub) {
  const m = S.milestones[id];
  if (!m) return;
  const all = msCourses(m), next = clone(m), was = msDone(m, sub);
  delete next.doneFor;
  if (sub && all.length > 1) {
    const set = new Set(m.status === 'done' ? all : (m.doneFor || []).filter(i => all.includes(i)));
    if (was) set.delete(sub); else set.add(sub);
    next.status = set.size === all.length ? 'done' : 'open';
    if (next.status === 'open' && set.size) next.doneFor = [...set];
  } else next.status = was ? 'open' : 'done';
  write('milestones', id, next, `${was ? 'Reopened' : 'Ticked'} milestone: ${msText(m, sub)}`);
  toast('Saved.', true);
}
function msSheet(id, sub) {
  const m = id ? S.milestones[id] : { title: '', status: 'open', ...(sub ? { subjects: [sub] } : {}) };
  if (!m) return;
  const on = id || sub ? msCourses(m) : [];
  editor({
    col: 'milestones', id, prefix: 'm', title: id ? 'Milestone' : 'New milestone',
    body: field('Title', inp('title', m.title, 'text', 'required')) + `<fieldset class="mk-set"><legend class="lab">Courses</legend><div class="kinds">${courseIds().map(i => `<label class="cpick"><input type="checkbox" name="ms-${esc(i)}"${on.includes(i) ? ' checked' : ''}> ${esc(subj(i).code)}</label>`).join('')}</div></fieldset><div class="two">${field('Date', inp('date', m.date, 'date'))}${field('Status', sel('status', [['open', 'Open'], ['done', 'Done']], m.status))}</div>` + field('Notes', area('note', m.note)),
    read: (f, old) => {
      const next = { order: Date.now(), ...old, title: f.title.trim(), date: f.date, status: f.status, note: f.note.trim() }, picked = courseIds().filter(i => f['ms-' + i]);
      /* Left as it was: the courses keep following the title. Changed, or chosen for a new one: stored. */
      if (picked.join() !== on.join() || sub) next.subjects = picked;
      if (next.status === 'done' || m.status === 'done') delete next.doneFor;
      else if (next.doneFor) next.doneFor = next.doneFor.filter(i => msCourses(next).includes(i));
      return next;
    },
    what: x => `milestone: ${x.title}`
  });
}
extend({ actions: { ms: d => msSheet(d.id), newms: d => msSheet(null, d.sub), tickms: d => tickMs(d.id, d.sub) } });
