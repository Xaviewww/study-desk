/* Summaries: the list of a course, the reader and the form. */
/* imports (written by dev/check.mjs) */
import { $, S, byOrder, esc, isLink, nextOrder, ofCourse, plural, subj } from './core.js';
import { extend } from './extend.js';
import { srcLink } from './library.js';
import { GL, dollars, needGL } from './text.js';
import { R, closeSheet, drawTex, editor, empty, field, inp, openLayer, sheet, toast } from './ui.js';
function listSheet(id) {
  const rows = ofCourse('summaries', id).sort(byOrder).map(x => {
    const from = (S.materials[x.material] || {}).name || x.materialName;
    const open = x.sections
      ? `<button class="grow" type="button" data-act="sumopen" data-id="${esc(x.id)}"><div class="t">${esc(x.title)}</div><div class="s">${plural(x.sections.length, 'section')}${from ? ` · from ${esc(from)}` : ''}</div></button>`
      : `<a class="grow" href="${isLink(x.url) ? esc(x.url) : '#'}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit"><span class="t">${esc(x.title)}</span> <span class="s">Opens in the browser ▸</span></a>`;
    return `<div class="row file">${open}<button class="ib" type="button" data-act="sumedit" data-id="${esc(x.id)}" aria-label="Edit ${esc(x.title)}">···</button></div>`;
  }).join('');
  sheet(`${subj(id).name}: summaries`, `<div class="files">${rows || empty('No summaries yet. Write one, or make one from a file with “Create from a file”.')}</div>`, null, { buttons: `<button class="btn pri grow" type="button" data-act="sumnew" data-id="${esc(id)}">+ Write a summary</button>` });
}
async function openSummary(id, y) {
  const x = S.summaries[id];
  if (!x || !x.sections) return;
  closeSheet();
  const r = openLayer({ id, kind: 'summary' }, x.title, `<button class="ib" id="rd-x">‹ ${esc(subj(x.subject).code)}</button><span class="ttl">${esc(x.title)}</span>${isLink(x.url) ? `<a class="ib lnkb" href="${esc(x.url)}" target="_blank" rel="noopener">Open the Doc ↗</a>` : ''}`), b = $('#rd-body');
  await needGL().catch(() => {});
  if (R !== r) return;
  b.innerHTML = GL ? `<article class="rd-text rich"><h1>${esc(x.title)}</h1>${x.intro ? `<div class="note">${esc(x.intro)}</div>` : ''}${x.sections.map(s => `<section><h2>${esc(s.heading)}</h2>${GL.toHtml(String(s.content))}${srcLink({ ...s, material: x.material, materialName: x.materialName })}</section>`).join('')}</article>` : empty('This summary can’t be opened right now. Check your connection and try again.');
  await drawTex(b);
  if (R === r) { b.scrollTop = y || 0; b.focus() }
}
/* "## Heading" starts a section. A section that keeps its heading keeps its source. */
function textSections(t, old = []) {
  const out = [];
  for (const l of t.replace(/\r/g, '').split('\n')) {
    const m = /^#{1,3} +(.+)$/.exec(l);
    if (m || (!out.length && l.trim())) out.push({ heading: m ? m[1].trim() : 'Summary', content: '' });
    if (!m && out.length) out.at(-1).content += l + '\n';
  }
  return out.map(s => { const o = old.find(x => x.heading === s.heading); return { ...s, content: dollars(s.content).trim(), ...(o && o.source ? { source: o.source, pages: o.pages } : {}) } }).filter(s => s.content);
}
function summarySheet(id, subject) {
  const x = id ? S.summaries[id] : {};
  if (!x) return;
  const was = x.sections || [], text = was.map(s => `## ${s.heading}\n${s.content}`).join('\n\n');
  editor({
    col: 'summaries', id, prefix: 's', title: id ? 'Summary' : 'New summary',
    body: `${field('Title', inp('title', x.title, 'text', 'required'))}<label class="f"><span class="lab">Text</span><textarea name="text" id="f-text" style="height:34vh">${esc(text)}</textarea></label><div class="note">Start each section with <b>## Heading</b>. Formulas: $x^2$, or $$…$$ on their own line.</div>${field('Link to a document (optional)', inp('url', x.url, 'url', 'placeholder="https://"'))}`,
    read: (f, old) => {
      const sections = f.text.trim() === text.trim() ? was : textSections(f.text, was), url = f.url.trim();
      if (url && !isLink(url)) return toast('The link must start with https://');
      if (!url && !sections.length) return toast('Write some text or add a link.');
      const next = { ...(id ? old : { subject, order: nextOrder(ofCourse('summaries', subject), 1), origin: 'manual', createdAt: new Date().toISOString() }), title: f.title.trim() || x.title, sections, url };
      if (!sections.length) delete next.sections;
      if (!url) delete next.url;
      return next;
    },
    what: s => `summary ${s.title}`
  });
}
extend({ actions: { summaries: d => listSheet(d.id), sumopen: d => openSummary(d.id, d.y), sumedit: d => summarySheet(d.id), sumnew: d => summarySheet(null, d.id) } });
