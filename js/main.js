/* Study Desk starts here. Order of reading: schema.js (the data), extend.js (how features plug in), features.js (the list). */
/* imports (written by dev/check.mjs) */
import { $, S, V, store } from './core.js';
import { connect, loaded, undo } from './db.js';
import { actions, extend, isTab, places, run, views } from './extend.js';
import { warmUp } from './features.js';
import { render, setChrome } from './nav.js';
import { R, closeReader, closeSheet, empty } from './ui.js';
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]');
  if (a && actions[a.dataset.act]) { e.preventDefault(); run(a.dataset.act, a.dataset, a) }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#shade[data-busy]')) { if ($('#sheetRoot').firstChild) closeSheet(); else if (R) closeReader() }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.ev,[role="button"]')) { e.preventDefault(); e.target.click() }
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !R && !e.target.matches('input,textarea')) { e.preventDefault(); undo() }
});
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (isTab(h) && h !== V.view) { V.view = h; render() } });

const dot = $('#dot');
function status(state, text) {
  dot.className = 'dot ' + (state === 'live' ? 'live' : 'stale');
  dot.title = text;
  if (state === 'late' && !loaded) $('#view').innerHTML = empty('The database can’t be reached yet. It will load when the connection returns.');
}
/* Several changes often arrive together: one redraw is enough. */
let queued = false;
const soon = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; render() }) } };

V.view = [location.hash.slice(1), store('sd-view'), 'week'].find(isTab);
setChrome();
connect(soon, status).then(ok => {
  if (!ok) { $('#view').innerHTML = empty('Study Desk needs its database. Start it with its launcher: “Study Desk.bat” on Windows, or python server/app.py.'); return }
  setInterval(() => { if (!$('#sf')) render() }, 60000);
  warmUp();
});
/* For trying things out in the browser console: StudyDesk.extend({...}), StudyDesk.run('planner'), StudyDesk.S.exams … */
window.StudyDesk = { S, V, views, actions, places, extend, run, render };
