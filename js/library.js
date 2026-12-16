/* The files of a course: their list on the course page, and reading what is stored. Adding files is in files.js. */
/* imports (written by dev/check.mjs) */
import { $, S, V, esc, fmtSize, ofCourse, plural, subj } from './core.js';
import { db } from './db.js';
import { extend, run } from './extend.js';
import { render } from './nav.js';
import { R, empty } from './ui.js';
export const KINDS = [['lecture', 'Lectures'], ['exercise', 'Exercises'], ['exam', 'Past exams'], ['notes', 'Notes'], ['other', 'Other']];
const rank = k => { const i = KINDS.findIndex(x => x[0] === k); return i < 0 ? KINDS.length - 1 : i };
export const kindName = k => KINDS[rank(k)][1];
export const filesOf = id => ofCourse('materials', id).sort((a, b) => rank(a.kind) - rank(b.kind) || String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
/* Files being added right now: {subject, name, state: run|ok|warn|bad, pc, msg}. */
export const JOBS = [];

export const importer = () => import('./lib/import.js');
/* The text of a file: [{n, label, text}], one entry per page, slide or section. */
export async function loadUnits(id, m) {
  const u = [];
  for (let i = 0; i < (m.parts || 0); i++) {
    const d = await db.doc(`materials/${id}/parts/${i}`).get();
    if (!d.exists) throw { gone: true };
    u.push(...d.data().units);
  }
  return u;
}
/* Opens the stored PDF of a file; rejects with {gone: true} when it no longer exists. */
export async function openStored(m) {
  const I = await importer(), r = await fetch('/_blob/' + encodeURIComponent(m.assetId));
  if (!r.ok) throw { gone: r.status === 404 };
  return I.openPdf(new Uint8Array(await r.arrayBuffer()));
}
/* "Lecture 2, page 12": opens the file there. Falls back to text when the file is gone. */
export function srcLink(x) {
  if (!x.source) return '';
  const m = S.materials[x.material], t = esc(`${m ? m.name : x.materialName || 'Course file'}, ${x.source}`);
  return m ? `<button class="src" type="button" data-act="src" data-id="${esc(x.material)}" data-p="${esc((x.pages || [])[0] || 1)}">${t} ▸</button>` : `<span class="note">${t}</span>`;
}

export function filesSection(id) {
  const all = filesOf(id), of = k => (k === 'all' ? all : all.filter(m => m.kind === k)), used = KINDS.filter(([k]) => of(k).length);
  const kind = used.some(([k]) => k === V.kind) ? V.kind : 'all', busy = JOBS.filter(j => j.subject === id && j.state === 'run').length;
  const chips = used.length > 1 ? `<div class="kinds">${[['all', 'All'], ...used].map(([k, l]) => `<button class="${k === kind ? 'on' : ''}" aria-pressed="${k === kind}" data-act="fkind" data-k="${k}">${l} ${of(k).length}</button>`).join('')}</div>` : '';
  const text = m => (m.textStatus === 'none' ? ' · <span class="warn-t">scan, no text</span>' : m.textStatus === 'partial' ? ` · <span class="warn-t">${esc(m.emptyUnits)} ${esc(m.unit)}s without text</span>` : '');
  const row = m => `<div class="row file"><span class="fmt">${esc(String(m.format || '').toUpperCase())}</span><button class="grow" data-act="file" data-id="${esc(m.id)}"><div class="t">${esc(m.name)}</div><div class="s">${kindName(m.kind)} · ${esc(plural(m.unitCount || 0, m.unit || 'page'))} · ${fmtSize(m.bytes || 0)}${text(m)}</div></button><button class="ib" data-act="fileedit" data-id="${esc(m.id)}" aria-label="Edit or delete ${esc(m.name)}">···</button></div>`;
  return `<section class="sec"><div class="sechead"><h2>Files</h2><button class="ib" data-act="addfiles" data-id="${esc(id)}">+ Add files</button></div>${busy ? `<div class="note">Adding ${plural(busy, 'file')}…</div>` : ''}${chips}<div class="files">${of(kind).map(row).join('') || empty(`No files yet. Add your lectures, exercises and past exams for ${esc(subj(id).code)} to read them here.`)}</div></section>`;
}
extend({ actions: { fkind: d => { V.kind = d.k; render() } } });

/* Files can be dropped anywhere on a course page. */
document.addEventListener('dragover', e => { if (e.dataTransfer && e.dataTransfer.types.includes('Files')) e.preventDefault() });
document.addEventListener('drop', e => {
  if (!e.dataTransfer || !e.dataTransfer.files.length) return;
  e.preventDefault();
  if (V.view === 'subject' && !R && !$('#sf')) run('addfiles', { id: V.subj, files: [...e.dataTransfer.files] });
});
