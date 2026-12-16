/* Adding files to a course, and the form of a file. How each format is read is in lib/import.js. */
/* imports (written by dev/check.mjs) */
import { $, S, V, clone, esc, numbers, ofCourse, plural, subj, uid } from './core.js';
import { subjField } from './courses.js';
import { assets, db, errText, noteHistory, removeDocs, write } from './db.js';
import { extend } from './extend.js';
import { JOBS, KINDS, importer, kindName } from './library.js';
import { render } from './nav.js';
import { area, ask, bindDrop, closeSheet, dropField, field, inp, on, sel, sheet, toast } from './ui.js';
/* Guess the category from the file name; it can be changed on the file. */
function guessKind(n) {
  n = n.toLowerCase().replace(/[_.-]+/g, ' ');
  if (/klausur|\bexams?\b|\bexamen|prüfung|pruefung|past ?paper|annales?|\b(ws|ss) ?\d\d|\b(midterm|final)\b/.test(n)) return 'exam';
  if (/\bnotes?\b|notizen|résumé|zusammenfassung|summary|formel|formula|cheat/.test(n)) return 'notes';
  if (/übung|uebung|exercise|exercice|tutorial|tutorium|\btd ?\d*\b|problem ?set|\bsheet\b|aufgabe|homework/.test(n)) return 'exercise';
  return 'lecture';
}
function paintJobs() {
  const box = $('#jobs');
  if (box) box.innerHTML = JOBS.filter(j => j.subject === box.dataset.s).slice(-12).reverse().map(j => `<div class="job" role="status"><b>${esc(j.name)}</b><span class="${{ bad: 'bad-t', warn: 'warn-t' }[j.state] || 'note'}">${esc(j.msg)}</span>${j.state === 'run' ? `<div class="bar"><i style="width:${Math.round(j.pc * 100)}%"></i></div>` : ''}</div>`).join('');
}
function addSheet(subject, files) {
  JOBS.splice(0, JOBS.length, ...JOBS.filter(j => j.state === 'run'));
  sheet(`Add to ${subj(subject).name}`, `${field('Category', sel('kind', [['auto', 'Choose from the file name'], ...KINDS], V.kind === 'all' ? 'auto' : V.kind))}
    ${dropField('f-files', 'Choose files or drop them here', 'PDF up to 20 MB. DOCX or PPTX up to 50 MB. TXT or MD up to 5 MB. 300 pages at most.', '.pdf,.docx,.pptx,.txt,.md,.markdown', true)}
    <div class="note">PDFs are kept as they are. Word and PowerPoint files are kept as text only: export them as PDF to keep slides and pictures.</div>
    <div class="files" id="jobs" data-s="${esc(subject)}"></div>
    <details><summary class="lab">Paste text instead</summary><div class="sec">${field('Title', inp('ptitle', ''))}${field('Text', area('ptext', ''))}<button class="btn" type="button" data-do="text">Add text</button></div></details>`);
  const add = (source, input, name) => queueImport(subject, $('#f-kind').value, source, input, name), take = l => { for (const f of l) add('file', { file: f }, f.name) };
  bindDrop('f-files', take);
  on('text', () => {
    const t = $('#f-ptext'), n = $('#f-ptitle'), name = n.value.trim();
    if (!t.value.trim()) return toast('Paste some text first.');
    add('text', { name, text: t.value }, name || 'Pasted text');
    t.value = n.value = '';
  });
  paintJobs();
  if (files) take(files);
}
/* One file after the other. */
let queue = Promise.resolve();
function queueImport(subject, kind, source, input, name) {
  const j = { subject, name, state: 'run', pc: 0, msg: 'Waiting…' }, paint = () => { paintJobs(); render() };
  JOBS.push(j);
  paint();
  queue = queue.then(() => runImport(j, kind, source, input)).catch(() => {}).then(() => { paint(); if (!$('#jobs')) toast(j.state === 'bad' ? `${j.name}: ${j.msg}` : `Added ${j.name}.`) });
}
async function runImport(j, kind, source, input) {
  const step = (msg, pc) => { Object.assign(j, { msg, pc }); paintJobs() }, end = (state, msg) => Object.assign(j, { state, msg });
  const id = uid('m');
  let assetId = null, saved = 0;
  try {
    step('Opening…', 0.05);
    const I = await importer(), x = await I.SOURCES[source](input, (n, all) => step(`Reading ${n} of ${all}…`, 0.05 + (0.55 * n) / all));
    const { file, units, hash, ...about } = x, dup = hash && ofCourse('materials', j.subject).find(m => m.hash === hash);
    if (dup) return end('warn', `Already in this course as “${dup.name}”.`);
    if (file) {
      if (!assets) throw new I.ImportError('The file storage is not available here. Reload the page and try again.');
      step('Saving the file…', 0.65);
      assetId = (await assets.upload(file, { type: 'application/pdf' })).id;
    }
    const parts = I.packParts(units);
    for (const u of parts) { step('Saving the text…', 0.75 + (0.2 * saved) / parts.length); await db.doc(`materials/${id}/parts/${saved}`).set({ units: u }); saved++ }
    /* Written last, so a file never appears in the list half saved. */
    const doc = { ...about, hash, subject: j.subject, kind: kind === 'auto' ? guessKind(x.name) : kind, source, assetId, parts: parts.length, addedAt: new Date().toISOString() };
    await db.doc('materials/' + id).set(doc);
    S.materials[id] = S.materials[id] || doc;
    noteHistory(`Added file “${x.name}” to ${subj(j.subject).code}`);
    const to = `Added to ${kindName(doc.kind)}`;
    end(x.textStatus === 'ok' ? 'ok' : 'warn', x.textStatus === 'none' ? `${to}. This PDF is a scan: you can read it here, but it has no text to make flashcards from.` : `${to}: ${plural(x.unitCount, x.unit)}${x.textStatus === 'partial' ? `, ${x.emptyUnits} of them without text` : ''}.`);
  } catch (e) {
    end('bad', e && (e.user || e.code === 'unsupported_type') ? e.message : errText(e, 'This file could not be added. Check your connection and try again.'));
    for (let i = 0; i <= saved; i++) db.doc(`materials/${id}/parts/${i}`).delete().catch(() => {});
    if (assetId) assets.delete(assetId).catch(() => {});
  }
}
function fileSheet(id) {
  const m = S.materials[id];
  if (!m) return;
  sheet('File', field('Name', inp('name', m.name, 'text', 'required')) + field('Category', sel('kind', KINDS, m.kind)) + subjField(m.subject, 'Course'), f => {
    closeSheet();
    write('materials', id, { ...clone(m), name: f.name.trim() || m.name, kind: f.kind, subject: f.subject }, '', { silent: true });
    toast('Saved.');
  }, { buttons: `<button class="btn" type="button" data-act="make" data-id="${esc(m.subject)}" data-file="${esc(id)}">Create from it</button>`, remove: () => ask('Delete this file?', `“${esc(m.name)}” will be deleted from Study Desk. This can’t be undone.`, 'Delete file', async () => {
    try {
      await db.doc('materials/' + id).delete();
      delete S.materials[id];
      render();
      toast('File deleted.');
      noteHistory(`Deleted file “${m.name}” from ${subj(m.subject).code}`);
      await removeDocs(numbers(0, (m.parts || 0) - 1).map(i => `materials/${id}/parts/${i}`));
      if (m.assetId && assets) await assets.delete(m.assetId);
    } catch (e) { if (S.materials[id]) toast('Not deleted: check your connection and try again.') }
  }) });
}
extend({ actions: { addfiles: d => addSheet(d.id, d.files), fileedit: d => fileSheet(d.id) } });
