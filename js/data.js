/* Backup, restore and erase. What a backup file looks like and how it is checked is in lib/backup.js. */
/* imports (written by dev/check.mjs) */
import { $, S, V, clone, esc, fmtD, fmtN, fmtSize, pause, plural, store, today } from './core.js';
import { allLoaded, assets, db, dbTry, downloads, errText, noteHistory, pool, setHold, write } from './db.js';
import { extend } from './extend.js';
import { go, render } from './nav.js';
import { COLS, SCHEMA } from './schema.js';
import { missingPic } from './text.js';
import { bindDrop, closeSheet, dropField, dropReader, field, inp, on, sheet, toast } from './ui.js';
const backupTool = () => import('./lib/backup.js');
const blobIds = c => [...((c.front || '') + (c.back || '')).matchAll(/\/_blob\/(\w+)/g)].map(m => m[1]);
/* Stored files (PDFs, pictures of cards) that these records use. */
const fileIds = cols => [...new Set([...Object.values(cols.materials).map(m => m.assetId), ...Object.values(cols.cards).flatMap(blobIds)].filter(Boolean))];
/* "9 courses, 9 exams, …" */
export const countText = cols => COLS.filter(c => SCHEMA[c].names && cols[c]).map(c => { const n = Object.keys(cols[c]).filter(i => c !== 'subjects' || i !== 'gen').length; return n && `${n} ${SCHEMA[c].names[n === 1 ? 0 : 1]}` }).filter(Boolean).join(', ');
const dayOf = ts => fmtN(Math.floor(new Date(ts).getTime() / 864e5));
const some = (n, w) => (n === 1 ? `1 ${w} is` : `${n} ${w}s are`);

/* Runs something long behind a window that can't be closed. step(text, 0…1) shows how far it is. */
async function busy(title, work) {
  if (!allLoaded()) { toast('Your data is still loading. Try again in a moment.'); return }
  $('#sheetRoot').innerHTML = `<div id="shade" data-busy="1"><div class="sheet" role="alertdialog" aria-label="${title}"><h2>${title}</h2><div id="bmsg" role="status">Preparing…</div><div class="bar"><i id="bbar" style="width:0"></i></div><div class="note">Keep this window open until it is finished.</div></div></div>`;
  try { return await work((t, p) => { $('#bmsg').textContent = t; $('#bbar').style.width = Math.round(p * 100) + '%' }) } finally { if ($('#shade[data-busy]')) closeSheet() }
}
/* Forgets what was on screen: it may not exist any more. */
function freshStart() { setHold(false); dropReader(); Object.assign(V, { fc: null, ctx: null, subj: null }); go('week') }

function dataSheet() {
  const last = (S.meta.backup || {}).last;
  sheet('Backup and data', `<div>In Study Desk now: ${esc(countText(S) || 'nothing yet')}.</div><div class="note">${last ? `Last backup: ${dayOf(last)}.` : 'No backup yet.'} A backup is one file with everything: courses, calendar, cards, progress and your PDFs. Keep it somewhere safe.</div>
    <label class="tick"><input type="checkbox" id="bfiles" checked> Include the PDFs and pictures</label><div class="acts"><button class="btn pri grow" type="button" id="bgo"${downloads ? '' : ' disabled'}>Back up now</button><button class="btn" type="button" data-act="restore">Restore a backup</button></div>${downloads ? '' : '<div class="warn-t">Saving files is not available here. Open Study Desk in a browser or in the Claude app on your computer.</div>'}
    <div class="sec" style="margin-top:10px"><span class="lab">Start from zero</span><div class="note">Erases everything in Study Desk: courses, calendar, cards, progress and files. The app itself stays, ready for new courses.</div><div><button class="btn dan" type="button" id="berase">Erase everything…</button></div></div>`);
  $('#bgo').onclick = () => backUp($('#bfiles').checked);
  $('#berase').onclick = eraseSheet;
}

/* ---------- back up ---------- */
async function backUp(withFiles) {
  let lost = 0;
  try {
    const blob = await busy('Backing up', async step => {
      const B = await backupTool(), collections = clone(S), parts = {}, files = [], ms = Object.entries(collections.materials), ids = withFiles ? fileIds(collections) : [];
      let n = 0;
      for (const [id, m] of ms) {
        parts[id] = [];
        for (let i = 0; i < (m.parts || 0); i++) { const d = await dbTry(() => db.doc(`materials/${id}/parts/${i}`).get(), 6); if (d.exists) parts[id].push(d.data()) }
        step(`Reading file texts: ${++n} of ${ms.length}`, (0.3 * n) / ms.length);
      }
      n = 0;
      await pool(ids, async id => {
        const r = await fetch('/_blob/' + id).catch(() => null);
        if (r && r.ok) files.push({ id, blob: await r.blob() }); else lost++;
        step(`Collecting PDFs and pictures: ${++n} of ${ids.length}`, 0.3 + (0.6 * n) / ids.length);
      });
      step('Writing the backup…', 0.95);
      return B.pack({ collections, parts, files });
    });
    if (!blob) return false;
    await downloads.save({ filename: `study-desk-backup-${today()}.zip`, data: blob });
    write('meta', 'backup', { last: new Date().toISOString() }, '', { silent: true });
    toast(`Backup saved (${fmtSize(blob.size)}).${lost ? ` ${plural(lost, 'file')} could not be read and ${lost === 1 ? 'is' : 'are'} missing.` : ''}`);
    return true;
  } catch (e) {
    toast({ declined: 'Backup not saved.', rate_limited: 'A save window is already open. Close it and try again.' }[e && e.code] || 'The backup failed. Check your connection and try again.');
    return false;
  }
}

/* ---------- restore ---------- */
function restoreSheet() {
  sheet('Restore a backup', `${dropField('rfile', 'Choose your backup file', 'study-desk-backup-….zip', '.zip')}<div id="rmsg" class="note" role="status"></div>`);
  const say = (cls, t) => { const m = $('#rmsg'); if (m) { m.className = cls; m.textContent = t } };
  bindDrop('rfile', async ([f]) => {
    say('note', 'Checking the backup…');
    await pause(30);
    try { const b = await (await backupTool()).unpack(f); if ($('#rmsg')) restoreCheck(b) } catch (e) { say('bad-t', e && e.user ? e.message : 'This backup can’t be read.') }
  });
}
function restoreCheck(b) {
  const here = countText(S) || Object.keys(S.milestones).length, miss = fileIds(b.collections).filter(i => !b.files.has(i)).length;
  const mode = (v, t, note, on) => `<label class="pick${on ? ' on' : ''}"><input type="radio" name="rmode" value="${v}"${on ? ' checked' : ''}><span><b>${t}</b><span class="note">${note}</span></span></label>`;
  sheet('Restore this backup?', `<div>${b.createdAt ? `Made on ${dayOf(b.createdAt)}. ` : ''}It holds ${esc(countText(b.collections) || 'nothing yet')}.</div>${miss ? `<div class="warn-t">${some(miss, 'PDF or picture')} not in this backup. Files that are still stored here stay readable.</div>` : ''}
    ${b.skipped ? `<div class="warn-t">${plural(b.skipped, 'record')} can’t be read and will be left out.</div>` : ''}
    ${here ? `<fieldset class="mk-set"><legend class="lab">What is here now</legend>${mode('replace', 'Replace it', `Study Desk becomes exactly what is in the backup. What is here now (${esc(countText(S))}) is erased.`, true)}${mode('add', 'Keep it and add what is missing', 'Nothing you have now is changed.')}</fieldset>` : ''}`, null, { buttons: '<button class="btn pri grow" type="button" id="rgo">Restore</button>' });
  $('#rgo').onclick = () => restore(b, !here || $('[name=rmode]:checked').value === 'replace');
}
async function restore(b, replace) {
  const made = [];
  let lost = 0, wrote = false;
  try {
    const done = await busy('Restoring', async step => {
      setHold(true);
      /* 1. Files first. If this fails, nothing here has changed yet. */
      const stored = new Set(assets ? (await assets.list()).assets.map(a => a.id) : []), map = new Map();
      const cols = Object.fromEntries(COLS.map(c => [c, Object.fromEntries(Object.entries(b.collections[c]).filter(([id]) => replace || !S[c][id]))])), ids = fileIds(cols);
      for (const [n, id] of ids.entries()) {
        step(`PDFs and pictures: ${n + 1} of ${ids.length}`, (0.4 * n) / ids.length);
        const f = b.files.get(id);
        if (stored.has(id)) map.set(id, id);
        else if (f && assets) { const a = await dbTry(async () => assets.upload(await f.get(), { type: f.type }), 6); made.push(a.id); map.set(id, a.id) }
        else lost++;
      }
      const pictures = h => String(h).replace(/<img src="\/_blob\/(\w+)" alt="">/g, (_, i) => (map.has(i) ? `<img src="/_blob/${map.get(i)}" alt="">` : missingPic));
      for (const m of Object.values(cols.materials)) m.assetId = map.get(m.assetId) || null;
      for (const c of Object.values(cols.cards)) { c.front = pictures(c.front); c.back = pictures(c.back) }
      for (const h of Object.values(cols.history)) if (h.assets) h.assets = h.assets.map(i => map.get(i)).filter(Boolean);
      /* 2. Records, in the order of the schema. Nothing is removed before everything from the backup is written. */
      const docs = [];
      for (const [id, m] of Object.entries(cols.materials)) { const p = b.parts[id] || []; m.parts = p.length; p.forEach((d, i) => docs.push([`materials/${id}/parts/${i}`, d])) }
      for (const c of COLS) for (const [id, d] of Object.entries(cols[c])) docs.push([`${c}/${id}`, d]);
      let n = 0;
      wrote = true;
      await pool(docs, async ([p, d]) => { await dbTry(() => db.doc(p).set(d), 6); step(`Records: ${++n} of ${docs.length}`, 0.4 + (0.45 * n) / docs.length) });
      for (const c of COLS) Object.assign(S[c], cols[c]);
      if (replace) {
        step('Removing what was here before…', 0.88);
        await wipe((c, i) => !b.collections[c][i], true);
        const keep = new Set(fileIds(S));
        for (const i of stored) if (!keep.has(i)) await assets.delete(i).catch(() => {});
        store('sd-make', ''); /* the draft of maker.js */
      }
      return true;
    });
    if (!done) return;
    freshStart();
    noteHistory(`Restored a backup${b.createdAt ? ` made on ${fmtD(b.createdAt.slice(0, 10))}` : ''}`);
    toast(`Restored: ${countText(b.collections)}.${lost ? ` ${some(lost, 'PDF or picture')} missing.` : ''}`);
  } catch (e) {
    /* Once records were written they may use the new files: these are tidied by the next restore. */
    if (!wrote) for (const i of made) assets.delete(i).catch(() => {});
    setHold(false);
    render();
    toast(errText(e, 'The restore stopped before the end. Nothing was erased. Check your connection and restore the backup again.'));
  }
}

/* ---------- delete ---------- */
/* Deletes every record for which test(collection, id, record) is true, with its text and, unless keepFiles, its stored files. */
export async function wipe(test, keepFiles) {
  const paths = [], gone = { materials: {}, cards: {} };
  for (const c of COLS) for (const [id, d] of Object.entries(S[c])) if (test(c, id, d)) {
    if (c === 'materials') for (let i = 0; i < (d.parts || 0); i++) paths.push(`materials/${id}/parts/${i}`);
    if (gone[c]) gone[c][id] = d;
    paths.push(`${c}/${id}`);
  }
  await pool(paths, async p => { await dbTry(() => db.doc(p).delete(), 6); const [c, i, part] = p.split('/'); if (!part) delete S[c][i] });
  if (keepFiles || !assets) return;
  const used = new Set(fileIds(S));
  for (const f of fileIds(gone)) if (!used.has(f)) await assets.delete(f).catch(() => {});
}
function eraseSheet() {
  const last = (S.meta.backup || {}).last, recent = last && Date.now() - new Date(last) < 36e5;
  sheet('Erase everything?', `<div>This deletes ${esc(countText(S) || 'all records')}, your calendar, your progress and the change history. <b>It can’t be undone.</b></div><div class="${recent ? 'note' : 'warn-t'}">${recent ? 'You made a backup less than an hour ago. Check that the file is in your downloads before you erase.' : 'You have no recent backup. Without one, your data is lost for good.'}</div>${recent || !downloads ? '' : '<div><button class="btn pri" type="button" data-do="backup">Back up first</button></div>'}${field('Type ERASE to confirm', inp('eword', '', 'text', 'autocapitalize="characters" autocorrect="off"'))}`, null, { buttons: '<button class="btn dan grow" type="button" id="ego" disabled>Erase everything</button>' });
  $('#f-eword').oninput = e => { $('#ego').disabled = e.target.value.trim().toUpperCase() !== 'ERASE' };
  on('backup', async () => { if (await backUp(true)) eraseSheet() });
  $('#ego').onclick = eraseAll;
}
async function eraseAll() {
  try {
    const done = await busy('Erasing', async step => {
      setHold(true);
      step('Deleting…', 0.5);
      await wipe(() => true, true);
      if (assets) for (const a of (await assets.list()).assets) await dbTry(() => assets.delete(a.id), 6);
      store('sd-make', '');
      try { for (const k of Object.keys(localStorage)) if (k.startsWith('sd-page-')) localStorage.removeItem(k) } catch (e) { /* this browser keeps no memory */ }
      return true;
    });
    if (!done) return;
    freshStart();
    toast('Everything is erased. Study Desk is ready for new courses.');
  } catch (e) {
    setHold(false);
    render();
    toast('Not everything could be erased. Check your connection and erase again.');
  }
}
extend({ actions: { data: dataSheet, restore: restoreSheet } });
