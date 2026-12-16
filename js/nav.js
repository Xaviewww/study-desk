/* What is on screen: drawing the current view and moving between views. */
/* imports (written by dev/check.mjs) */
import { $, S, V, d2n, esc, hasCourses, nextExam, nextFrame, store, subj, todayN } from './core.js';
import { hold, loaded, undo, undoable } from './db.js';
import { extend, isTab, tabs, views } from './extend.js';
import { empty } from './ui.js';
const back = { view: 'exams', y: 0 };
export const backLabel = () => (views[back.view] || {}).label || 'Back';

export function setChrome() {
  const on = isTab(V.view) ? V.view : back.view, all = tabs();
  if ($('#rail').childElementCount !== all.length) $('#rail').innerHTML = all.map(t => `<button data-v="${t.id}" data-act="view">${t.label}</button>`).join('');
  for (const b of $('#rail').children) b.dataset.v === on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  const t = todayN(), next = nextExam();
  $('#tminus').innerHTML = next ? `<b>T−${d2n(next.date) - t} d</b> ${esc(subj(next.subject).code)}` : '';
  $('#undoBtn').disabled = !undoable().length;
}
/* One broken feature must not take the rest of the screen with it. */
export function safe(draw, ...args) {
  try { return draw(...args) } catch (e) { console.error(e); return empty('This part can’t be shown right now.') }
}
export function render() {
  if (hold) return;
  if (V.drag) { V.pending = true; return }
  nextFrame();
  setChrome();
  if (!loaded && !Object.keys(S.subjects).length) return;
  const box = $('#view'), y = box.scrollTop, v = views[V.view] || views.week;
  const draw = () => { box.innerHTML = (loaded && !hasCourses() && v.label ? welcome() : '') + safe(v.draw) };
  draw();
  if (v.after) v.after(box, draw);
  box.scrollTop = y;
}
export function go(v) {
  V.view = v;
  store('sd-view', v);
  try { history.replaceState(null, '', '#' + v) } catch (e) { location.hash = v }
  render();
  $('#view').scrollTop = 0;
}
/* Opens a view that is not a tab; "back" returns to the tab and the place it was opened from. */
export function goInto(view, set = {}) {
  if (isTab(V.view)) { back.view = V.view; back.y = $('#view').scrollTop; V.ctx = null }
  Object.assign(V, set, { view });
  render();
  $('#view').scrollTop = 0;
}
export function goSubject(id, ctx) {
  goInto('subject', { subj: id, ...(ctx ? { ctx } : {}), ...(V.subj !== id ? { kind: 'all' } : {}) });
}
function goBack() { const y = back.y; go(back.view); $('#view').scrollTop = y }

const welcome = () => `<section class="welcome"><h2>Welcome to Study Desk</h2><p>Your calendar, course files, flashcards and summaries in one place. Start with your courses: everything else attaches to them.</p><div class="acts"><button class="btn pri" data-act="setup">Add my courses</button><button class="btn" data-act="restore">Restore a backup</button></div></section>`;

extend({ actions: { view: d => go(d.v), back: goBack, subject: d => goSubject(d.id), undo } });
