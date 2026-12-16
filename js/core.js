/* State and small helpers used everywhere. */
/* imports (written by dev/check.mjs) */
import { COLS } from './schema.js';
/* S.<collection>[id]: a live copy of the database. V: what is being looked at (never saved). */
export const S = Object.fromEntries(COLS.map(c => [c, {}]));

export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const clone = o => (o == null ? o : JSON.parse(JSON.stringify(o)));
export const uid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const pause = ms => new Promise(r => setTimeout(r, ms));
/* Small memory of this browser only; may be empty or blocked. */
export function store(k, v) {
  try { if (v !== undefined) localStorage.setItem(k, v); return localStorage.getItem(k) } catch (e) { return null }
}
export const r1 = x => Math.round(x * 10) / 10;
export const numbers = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const fmtSize = b => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
/* Text of a piece of HTML, read without running it. */
export const plain = h => new DOMParser().parseFromString(String(h), 'text/html').body.textContent.trim();
export const isLink = u => /^https:\/\//i.test(u || '');

/* ---------- days and times: a day is a number (days since 1970), a time is minutes since midnight ---------- */
export const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const d2n = s => { const [y, m, d] = s.split('-').map(Number); return Math.floor(Date.UTC(y, m - 1, d) / 864e5) };
export const n2d = n => new Date(n * 864e5).toISOString().slice(0, 10);
export const wd0 = n => (((n + 3) % 7) + 7) % 7; /* 0 = Monday */
export const wkStart = n => n - wd0(n);
export const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m };
export const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
export const todayN = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) };
export const nowM = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() };
export const today = () => n2d(todayN());
export const fmtN = n => { const d = new Date(n * 864e5); return `${DAY[wd0(n)]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}` };
export const fmtD = s => (s ? fmtN(d2n(s)) : 'no date');
export const isoWeek = n => { const th = wkStart(n) + 3, y = new Date(th * 864e5).getUTCFullYear(); return Math.floor((th - Date.UTC(y, 0, 1) / 864e5) / 7) + 1 };

export const V = { view: 'week', kind: 'all', ctx: null, week: wkStart(todayN()), day: todayN(), drag: null, pending: false };
/* Grows with every redraw: lets a calculation be reused while one screen is drawn. */
export let frame = 0;
export const nextFrame = () => ++frame;

/* ---------- reading records ---------- */
export const list = c => Object.entries(S[c]).map(([id, v]) => ({ id, ...v }));
export const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
export const byDate = (a, b) => (a.date || '9').localeCompare(b.date || '9') || (a.time || a.start || '').localeCompare(b.time || b.start || '');
export const nextOrder = (l, first = 0) => l.reduce((a, x) => Math.max(a, (x.order || 0) + 1), first);
/* Records of one collection that belong to a course. */
export const ofCourse = (c, id) => list(c).filter(x => x.subject === id);
export const settings = () => S.meta.settings || {};
export const subj = id => S.subjects[id] || { code: id || '?', name: id || 'Unknown', color: '#808A94' };
export const cst = id => `--c:${esc(subj(id).color)}`;
/* "gen" is the built-in course for light tasks; it is not counted as a course. */
export const courseIds = () => list('subjects').filter(s => s.id !== 'gen').sort(byOrder).map(s => s.id);
export const hasCourses = () => courseIds().length > 0;
/* An exam whose status starts with Postponed stays in the list but is left out of countdowns and warnings. */
export const postponed = e => /^\s*postponed/i.test(e.status || '');
export const nextExam = () => { const t = today(); return list('exams').filter(e => e.date && !postponed(e) && e.date >= t).sort(byDate)[0] };
