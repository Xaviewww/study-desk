/* What Study Desk is made of. To add a feature: write js/<name>.js with an extend({...}) call (see extend.js), then
   - import it here when it shows something in a view, or
   - add it to LATER with its action names when it only opens on a click: it is then loaded at the first click. */
/* imports (written by dev/check.mjs) */
import { V, todayN } from './core.js';
import { actions, extend, places } from './extend.js';
import { closeSheet, sheet, toast } from './ui.js';
import './today.js';
import './week.js';
import './month.js';
import './exams.js';
import './progress.js';
import './course.js';
import './cards.js';

const LATER = {
  more: ['more', 'com', 'newcom'],
  setup: ['setup', 'newcourse', 'editcourse', 'planner', 'period', 'newperiod'],
  data: ['data', 'restore'],
  files: ['addfiles', 'fileedit'],
  reader: ['file', 'src'],
  summaries: ['summaries', 'sumopen', 'sumedit', 'sumnew'],
  'cards-edit': ['decks', 'deckedit', 'addcards', 'cardedit'],
  maker: ['make'],
  ai: ['aisettings']
};
for (const [file, names] of Object.entries(LATER))
  for (const name of names) {
    const first = async (d, el) => {
      try { await import(`./${file}.js`) } catch (e) { console.error(e); return toast('This can’t be opened right now. Check your connection and try again.') }
      if (actions[name] !== first) return actions[name](d, el);
    };
    extend({ actions: { [name]: first } });
  }
/* Fetches them when the app is idle, so the first click does not wait. */
export const warmUp = () => (window.requestIdleCallback || setTimeout)(() => { for (const f of Object.keys(LATER)) import(`./${f}.js`).catch(() => {}) });

extend({
  add: [{ at: 10, label: 'Study block', act: 'newblock' }, { at: 20, label: 'Class', act: 'newclass' }, { at: 30, label: 'Exam', act: 'newexam' }, { at: 40, label: 'Course', act: 'newcourse' }],
  more: [{ at: 10, label: 'Planner settings', act: 'planner' }, { at: 20, label: 'Backup and data', act: 'data' }, { at: 30, label: 'AI services', act: 'aisettings' }],
  actions: {
    close: closeSheet,
    add: () => {
      const n = V.view === 'week' ? Math.max(V.week, Math.min(V.week + 6, todayN())) : V.day;
      sheet('Add', `<div class="acts">${places.add.map(x => `<button class="btn grow" type="button" data-act="${x.act}" data-n="${n}">${x.label}</button>`).join('')}</div>`);
    }
  }
});
