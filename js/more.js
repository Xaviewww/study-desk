/* The ··· menu: settings, commitments, history, and changes exchanged with a chat by hand. */
/* imports (written by dev/check.mjs) */
import { $, DAY, S, byDate, clone, d2n, esc, isLink, list, plural, r1, settings, todayN, uid } from './core.js';
import { newest, write } from './db.js';
import { extend, places } from './extend.js';
import { blockGap, isMarked } from './plan.js';
import { SCHEMA } from './schema.js';
import { area, ask, editor, empty, field, inp, on, sel, sheet, toast, weekdaySel } from './ui.js';
const KIND = [['sport', 'Sport'], ['rest', 'Rest day'], ['leisure', 'Protected leisure']];
function commitmentSheet(id) {
  const c = id ? S.commitments[id] : { kind: 'leisure', weekday: 6, start: '17:00', end: '23:59' };
  if (!c) return;
  editor({
    col: 'commitments', id, prefix: 'k', title: id ? 'Commitment' : 'New commitment',
    body: field('Type', sel('kind', KIND, c.kind)) + field('Title', inp('title', c.title, 'text', 'required')) + `<div class="three">${field('Weekday', weekdaySel(c.weekday))}${field('Start', inp('start', c.start, 'time', 'required'))}${field('End', inp('end', c.end, 'time', 'required'))}</div>`,
    read: f => ({ kind: f.kind, title: f.title.trim(), weekday: Number(f.weekday), start: f.start, end: f.end }),
    what: x => `commitment: ${x.title} (${DAY[x.weekday - 1]})`
  });
}
function moreSheet() {
  const coms = list('commitments').sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start)).map(c => `<button class="row" type="button" data-act="com" data-id="${esc(c.id)}"><span class="grow"><span class="t">${esc(c.title)}</span> <span class="s">${DAY[c.weekday - 1]} ${c.kind === 'rest' ? 'all day' : c.start + '–' + c.end}</span></span></button>`).join('');
  const past = list('history').sort(newest).slice(0, 30).map(h => `<div class="row"><div class="grow"><div class="t" style="font-weight:400">${esc(h.summary)}</div><div class="s">${new Date(h.ts).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} · ${h.actor === 'claude' ? 'Claude' : 'You'}${h.undone ? ' · undone' : ''}</div></div></div>`).join('');
  const plan = settings().planDocUrl;
  sheet('More', `<div class="acts">${places.more.map(x => `<button class="btn grow" type="button" data-act="${x.act}">${x.label}</button>`).join('')}</div><div class="sec"><div class="sechead"><span class="lab">Commitments</span><button class="ib" type="button" data-act="newcom">+ Add</button></div>${coms || empty('None yet.')}</div>
  <div class="sec"><span class="lab">Change history</span>${past || empty('No changes yet.')}</div>
  <div class="sec"><span class="lab">Sync with a chat by hand</span><div class="note">Use this only if a chat can’t reach the database. Copy the snapshot into the chat, then paste Claude’s changes here.</div>
  <div class="acts"><button class="btn" type="button" data-do="copy">Copy snapshot</button></div>${field('Changes from Claude', area('paste', ''))}<div class="acts"><button class="btn" type="button" data-do="paste">Review changes</button></div></div>
  ${isLink(plan) ? `<a class="note" href="${esc(plan)}" target="_blank" rel="noopener">Open my plan document</a>` : ''}`);
  on('copy', async () => {
    const t = snapshot(), box = $('#f-paste');
    try { await navigator.clipboard.writeText(t); toast('Snapshot copied.') } catch (e) { box.value = t; box.select(); toast('Press Ctrl+C to copy the selected text.') }
  });
  on('paste', () => review($('#f-paste').value));
}
/* What a chat needs to know to plan with: {collection: the fields it gets}. */
function snapshot() {
  const t = todayN(), pick = (l, ...keys) => l.map(x => Object.fromEntries(keys.map(k => [k, x[k]]))), blocks = list('blocks').sort(byDate);
  return JSON.stringify({
    app: 'Study Desk', takenAt: new Date().toISOString(), gapHours: r1(blockGap()),
    blocksNext14Days: pick(blocks.filter(b => d2n(b.date) >= t && d2n(b.date) <= t + 14), 'id', 'subject', 'topic', 'date', 'start', 'end', 'status', 'actualH'),
    recentlyMarked: pick(blocks.filter(isMarked).slice(-20), 'id', 'subject', 'date', 'status', 'actualH'),
    exams: pick(list('exams'), 'id', 'subject', 'date', 'time'),
    openMilestones: pick(list('milestones').filter(m => m.status !== 'done'), 'id', 'title', 'date'),
    topicsInProgress: pick(list('topics').filter(x => x.status === 'doing'), 'id', 'title', 'note'),
    recentChanges: pick(list('history').sort(newest).slice(0, 15), 'ts', 'actor', 'summary')
  }, null, 1);
}
/* Changes written by a chat: {summary, changes: [{op: set|update|delete, collection, id, data}]}. All of them are usable, or none is applied. */
async function review(text) {
  let p, clean;
  try { p = JSON.parse(text) } catch (e) { return toast('That text is not valid. Copy the whole block from Claude.') }
  try { clean = (await import('./lib/backup.js')).cleanDoc } catch (e) { return toast('This can’t be opened right now. Check your connection and try again.') }
  const all = p && Array.isArray(p.changes) ? p.changes : [];
  const ok = c => {
    const s = c && Object.hasOwn(SCHEMA, c.collection) && SCHEMA[c.collection];
    if (!s || s.closed || typeof c.id !== 'string' || !/^[\w\-.]+$/.test(c.id)) return false;
    if (c.op === 'delete') return true;
    c.next = c.op === 'update' ? { ...clone(S[c.collection][c.id]), ...c.data } : c.op === 'set' ? c.data : null;
    if (!c.next || typeof c.next !== 'object' || Array.isArray(c.next)) return false;
    c.next = clean(c.next); /* pasted text may come from anywhere: no active HTML, only real dates and links */
    return !s.valid || s.valid(c.next);
  };
  if (!all.length || !all.every(ok)) return toast('No usable changes found in that text.');
  ask('Apply changes from Claude', `<div class="note">${esc(p.summary)} ${plural(all.length, 'change')}.</div>${all.slice(0, 12).map(c => `<div class="note">${esc(c.op)} ${esc(c.collection)}/${esc(c.id)}</div>`).join('')}`, 'Apply', () => {
    const group = uid('g');
    for (const c of all) write(c.collection, c.id, c.op === 'delete' ? null : c.next, p.summary || `Sync: ${c.op} ${c.collection}/${c.id}`, { group, actor: 'claude' });
    toast('Applied.', true);
  }, { danger: false });
}
extend({ actions: { more: moreSheet, com: d => commitmentSheet(d.id), newcom: () => commitmentSheet() } });
