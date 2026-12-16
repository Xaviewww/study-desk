/* The database: connecting, saving one record with Undo, saving or deleting many. */
/* imports (written by dev/check.mjs) */
import { S, clone, list, pause, uid } from './core.js';
import { render } from './nav.js';
import { COLS, SCHEMA } from './schema.js';
import { toast } from './ui.js';
export let db = null, assets = null, downloads = null;
/* runtime: where the services come from. claude.ai (or a test) sets window.claude; otherwise the local server (lib/local.js). */
export let runtime = null;
/* loaded: everything the calendar needs has arrived. hold: no redraw while a restore or erase is running. */
export let loaded = false, hold = false;
export const setHold = x => { hold = x };

const fresh = new Set();
const START = COLS.filter(c => !SCHEMA[c].later);
export const allLoaded = () => COLS.every(c => fresh.has(c));

/* Keeps S in step with the database. onData runs after every change, status(state, text) when the connection changes. */
export async function connect(onData, status) {
  const c = runtime = window.claude || await import('./lib/local.js').then(m => m.local(), () => null);
  db = c && c.use ? await c.use('db') : null;
  if (!db) return false;
  c.use('assets').then(a => { assets = a }, () => {});
  c.use('downloads').then(d => { downloads = d }, () => {});
  c.use('sample').catch(() => {});
  const timer = setTimeout(() => status('late', 'Waiting for the database. What you see may be out of date.'), 10000);
  for (const col of COLS)
    db.collection(col).onSnapshot(q => {
      S[col] = Object.fromEntries(q.docs.map(d => [d.id, d.data()]));
      if (!q.metadata.fromCache) fresh.add(col);
      if (!loaded && START.every(x => fresh.has(x))) { loaded = true; clearTimeout(timer); status('live', 'Live'); setTimeout(trimHistory, 3000) }
      onData();
    }, () => status('lost', 'Connection lost. Reload to reconnect.'));
  return true;
}

/* ---------- one record ---------- */
let chain = Promise.resolve();
export const enqueue = f => (chain = chain.then(f, f));
export function record(entry) {
  const id = uid('h'), e = { ts: new Date().toISOString(), actor: 'user', ...entry };
  S.history[id] = e;
  return db.doc('history/' + id).set(clone(e));
}
/* Shows the change at once, then saves it with a line of history. next = null deletes.
   opt: group (changes undone together), silent (no history), actor. */
export function write(col, id, next, summary, opt = {}) {
  const before = clone(S[col][id]) || null, group = opt.group || uid('g');
  const put = x => { if (x) S[col][id] = x; else delete S[col][id]; render() };
  put(next);
  return enqueue(async () => {
    try {
      const ref = db.doc(`${col}/${id}`);
      if (next) await ref.set(clone(next)); else await ref.delete();
      if (!opt.silent) await record({ action: next ? (before ? 'update' : 'create') : 'delete', collection: col, docId: id, summary, before, after: next || null, group, actor: opt.actor || 'user' });
    } catch (e) {
      put(before);
      toast(`Not saved: ${e.code === 'quota_exceeded' ? 'the database is full' : 'check your connection and try again'}.`);
    }
  });
}

/* ---------- undo ---------- */
export const undoable = () => list('history').filter(h => !h.undone && h.action !== 'undo' && h.collection && h.collection !== 'history').sort(newest);
export const newest = (a, b) => b.ts.localeCompare(a.ts);
const setUndone = id => { S.history[id] = { ...S.history[id], undone: true }; return db.doc('history/' + id).update({ undone: true }) };
export async function undo() {
  const all = undoable();
  if (!all.length) return;
  const items = all.filter(h => h.group === all[0].group), what = 'Undid: ' + items[0].summary;
  for (const h of items) {
    await write(h.collection, h.docId, h.before, '', { silent: true });
    if (h.docs) await removeDocs(h.docs).catch(() => toast('Some records could not be removed. Check your connection.'));
    if (h.assets && assets) for (const a of h.assets) assets.delete(a).catch(() => {});
    await enqueue(() => setUndone(h.id));
  }
  await enqueue(() => record({ action: 'undo', summary: what }));
  toast(what);
  render();
}
/* History is kept for Undo and the list in ···. Once there are more than KEEP lines, the oldest go, so it can't grow forever. */
const KEEP = 2000;
function trimHistory() {
  const old = list('history').sort(newest).slice(KEEP);
  if (old.length) pool(old.map(h => 'history/' + h.id), p => dbTry(() => db.doc(p).delete())).catch(() => {});
}
/* Lines of history that would bring back something without its course, cards or files lose their Undo. */
export const forgetUndo = test => { for (const h of undoable().filter(test)) enqueue(() => setUndone(h.id)).catch(() => {}) };
/* A line without Undo, for what can't be brought back. */
export const noteHistory = summary => enqueue(() => record({ action: 'files', summary })).catch(() => {});

/* ---------- many records ---------- */
const BUSY = ['resource_exhausted', 'rate_limited', 'unavailable'];
/* Tries again when the server asks to slow down. */
export async function dbTry(f, max = 3) {
  for (let n = 0; ; n++)
    try { return await f() } catch (e) {
      if (n > max || !BUSY.includes(e && e.code)) throw e;
      await pause(700 * 2 ** n + Math.random() * 300);
    }
}
/* Four at a time; stops at the first error. */
export async function pool(items, f) {
  let i = 0, err = null;
  await Promise.all([0, 1, 2, 3].map(async () => {
    while (i < items.length && !err) { const x = items[i++]; try { await f(x) } catch (e) { err = err || e } }
  }));
  if (err) throw err;
}
/* Paths such as "cards/k-001". The learning progress of a card goes with it. */
export function removeDocs(paths) {
  const all = paths.flatMap(p => { const [c, i] = p.split('/'); return c === 'cards' && S.cardstate[i] ? [p, 'cardstate/' + i] : [p] });
  return pool(all, async p => { await dbTry(() => db.doc(p).delete()); const [c, i, part] = p.split('/'); if (!part) delete S[c][i] });
}

const ERRORS = { quota_exceeded: 'The database is full. Delete some files first.', quota_or_state: 'The file storage is full. Delete some files first.', rate_limited: 'Too many changes at once. Wait a minute and try again.', too_large: 'This file is too large to store.' };
ERRORS.resource_exhausted = ERRORS.rate_limited;
export const errText = (e, fallback) => (e && ERRORS[e.code]) || fallback;
