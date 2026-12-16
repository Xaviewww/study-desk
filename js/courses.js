/* Creating a course, and choosing one in a form. */
/* imports (written by dev/check.mjs) */
import { $, S, byOrder, courseIds, fmtD, hasCourses, list, nextOrder, subj, uid } from './core.js';
import { write } from './db.js';
import { field, inp, sel, toast } from './ui.js';
export const COLORS = ['#1C7ED6', '#D9480F', '#2F9E44', '#7048E8', '#D6336C', '#12B5C9', '#E0A100', '#A0622A', '#8FA31E', '#E8590C', '#4263EB', '#0CA678'];
export const freeColor = () => { const used = Object.values(S.subjects).map(s => s.color); return COLORS.find(c => !used.includes(c)) || COLORS[used.length % COLORS.length] };
/* "Fluid Mechanics II" gives "FM II"; "Entrepreneurship" gives "ENT". */
export function suggestCode(name) {
  const w = name.trim().split(/[\s\-–/]+/).filter(Boolean), num = w.length > 1 && /^([IVX]+|\d+)$/.test(w.at(-1)) ? ' ' + w.pop() : '';
  const big = w.filter(x => !/^(and|of|the|for|to|in|et|de|des|du|la|le|les|und|der|die|das|für|&)$/i.test(x));
  return ((big.length > 1 ? big.map(x => x[0]).join('').slice(0, 4) : (big[0] || '').slice(0, 3)).toUpperCase() + num).trim();
}
export function makeCourse({ name, code, color }, group) {
  code = (code || suggestCode(name) || 'C').trim().slice(0, 10);
  name = name.trim();
  let id = code.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!id || id === 'gen' || S.subjects[id]) id = uid('c');
  if (!S.subjects.gen) write('subjects', 'gen', { code: 'Light', name: 'Light tasks and catch-up', color: '#7A8894', order: 999 }, '', { silent: true });
  write('subjects', id, { code, name, color: color || freeColor(), order: nextOrder(courseIds().map(i => S.subjects[i]), 1) }, `Added course ${name}`, { group });
  return id;
}
/* An exam with only what is known so far. */
export const makeExam = (subject, { date, time, effortH }, group) => write('exams', uid('e'), { subject, date, time: time || null, durationMin: null, status: '', effortH: effortH ? Number(effortH) : null, notes: '' }, `Added ${subj(subject).code} exam (${fmtD(date)})`, { group });

export const subjOpts = () => list('subjects').sort(byOrder).map(s => [s.id, `${s.code} · ${s.name}`]);
/* The course field of a form, with "+ New course". sheet() calls takeNewCourse before saving. */
const NEW = '__new';
export function subjField(v, label = 'Subject') {
  const none = !hasCourses(), now = v && S.subjects[v] ? v : none ? NEW : courseIds()[0];
  return field(label, sel('subject', [...(none && S.subjects.gen ? [] : subjOpts()), [NEW, '+ New course']], now))
    + `<div class="two" id="newc"${now === NEW ? '' : ' hidden'}>${field('Course name', inp('ncname', ''))}${field('Short code (optional)', inp('nccode', '', 'text', 'maxlength="10" placeholder="FM II"'))}</div>`;
}
document.addEventListener('change', e => {
  if (e.target.id !== 'f-subject' || !$('#newc')) return;
  $('#newc').hidden = e.target.value !== NEW;
  if (e.target.value === NEW) $('#f-ncname').focus();
});
/* Creates the course and chooses it in the form, so a second try does not create it twice. */
export function takeNewCourse(f) {
  if (f.subject !== NEW) return true;
  if (!f.ncname.trim()) { toast('Give the new course a name.'); $('#f-ncname').focus(); return false }
  f.subject = makeCourse({ name: f.ncname, code: f.nccode });
  const s = $('#f-subject'), c = subj(f.subject);
  s.prepend(new Option(`${c.code} · ${c.name}`, f.subject));
  s.value = f.subject;
  $('#newc').hidden = true;
  return true;
}
