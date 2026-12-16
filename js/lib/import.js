/* Study Desk: reads course material and returns plain text with its page, slide or section.
   No access to the app or its database. Every source returns the same shape, so another
   source (not only a local file) can be added to SOURCES later:
   {name, format, unit, unitCount, emptyUnits, textStatus, units:[{n,label,text}], bytes, file|null} */

export const LIMITS = { pdfMB: 20, officeMB: 50, textMB: 5, units: 300 };
const UNIT_CHARS = 12000;          /* longest piece of text kept as one unit */
const XML_MAX = 60 * 1024 * 1024;  /* unpacked size allowed for one part of an Office file */

/* An error whose message can be shown to the student as it is. */
export class ImportError extends Error { constructor(m) { super(m); this.user = true } }
const fail = m => { throw new ImportError(m) };
const here = p => new URL(p, import.meta.url).href;
const wellFormed = s => new TextDecoder().decode(new TextEncoder().encode(s)); /* drops broken characters the database would refuse */
const clean = s => wellFormed(String(s || '')).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
  .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/* ---------- libraries, loaded only when needed ---------- */
let pdfLib = null, zipLib = null;
export function pdfjs() {
  return pdfLib || (pdfLib = import(here('../../vendor/pdf.min.js')).then(m => {
    m.GlobalWorkerOptions.workerSrc = here('../../vendor/pdf.worker.min.js');
    return m;
  }).catch(e => { pdfLib = null; throw e }));
}
export async function openPdf(data) {
  const lib = await pdfjs();
  return lib.getDocument({ data, isEvalSupported: false, enableXfa: false }).promise;
}
export function jszip() {
  return zipLib || (zipLib = new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = here('../../vendor/jszip.min.js');
    s.onload = () => ok(window.JSZip);
    s.onerror = () => { zipLib = null; no(new Error('jszip')) };
    document.head.appendChild(s);
  }));
}

/* ---------- helpers ---------- */
function capUnits(units) {
  const out = [];
  for (const u of units) {
    let t = u.text, k = 1;
    if (t.length <= UNIT_CHARS) { out.push(u); continue }
    while (t.length) {
      let cut = t.length <= UNIT_CHARS ? t.length : t.lastIndexOf('\n', UNIT_CHARS);
      if (cut < UNIT_CHARS / 2) cut = Math.min(t.length, UNIT_CHARS);
      out.push({ n: u.n, label: k > 1 ? `${u.label} (${k})` : u.label, text: t.slice(0, cut).trim() });
      t = t.slice(cut).trim(); k++;
    }
  }
  return out;
}
function finish(base, units, count) {
  const kept = units.map(u => ({ n: u.n, label: u.label, text: clean(u.text) }));
  const empty = kept.filter(u => u.text.length < (base.format === 'pdf' ? 15 : 1)).length;
  const textStatus = empty === kept.length ? 'none' : empty > kept.length * 0.4 ? 'partial' : 'ok';
  return { ...base, unitCount: count ?? kept.length, emptyUnits: empty, textStatus, units: capUnits(kept.filter(u => u.text)) };
}
const tooBig = (file, mb) => { if (file.size > mb * 1048576) fail(`This file is ${(file.size / 1048576).toFixed(1)} MB. The limit for this type is ${mb} MB.`) };
const tooLong = (n, word) => { if (n > LIMITS.units) fail(`This file has ${n} ${word}s. The limit is ${LIMITS.units}. Split it and add the parts.`) };

/* ---------- PDF ---------- */
async function readPdf(file, progress) {
  tooBig(file, LIMITS.pdfMB);
  let doc;
  try { doc = await openPdf(new Uint8Array(await file.arrayBuffer())) }
  catch (e) {
    if (e && e.name === 'PasswordException') fail('This PDF is protected by a password. Save a copy without the password and add that one.');
    if (e && e.name === 'InvalidPDFException') fail('This PDF is damaged or is not really a PDF. Try to open it and export it again.');
    throw e;
  }
  try {
    tooLong(doc.numPages, 'page');
    const units = [];
    for (let n = 1; n <= doc.numPages; n++) {
      progress(n, doc.numPages);
      let text = '';
      try {
        const page = await doc.getPage(n), c = await page.getTextContent();
        text = c.items.map(i => (i.str || '') + (i.hasEOL ? '\n' : '')).join('');
        page.cleanup();
      } catch (e) { /* one unreadable page must not lose the others */ }
      units.push({ n, label: `page ${n}`, text });
    }
    return finish({ format: 'pdf', unit: 'page', file }, units, doc.numPages);
  } finally { doc.destroy() }
}

/* ---------- Office files ---------- */
async function unzip(file) {
  tooBig(file, LIMITS.officeMB);
  const Zip = await jszip();
  try { return await Zip.loadAsync(await file.arrayBuffer()) }
  catch (e) { fail('This file can’t be opened. It may be damaged, protected by a password, or in the old .doc or .ppt format. Save it again as .docx, .pptx or PDF.') }
}
async function xml(zip, path) {
  const f = zip.file(path); if (!f) return null;
  if (f._data && f._data.uncompressedSize > XML_MAX) fail('This file is too large once unpacked.');
  const d = new DOMParser().parseFromString(await f.async('string'), 'application/xml');
  if (d.getElementsByTagName('parsererror').length) fail('This file is damaged and can’t be read. Try to export it again.');
  return d;
}
const named = (el, name) => [...el.getElementsByTagNameNS('*', name)];
const attr = (el, name) => { for (const a of el.attributes) if (a.localName === name) return a.value; return '' };
const inFallback = el => { for (let p = el.parentNode; p; p = p.parentNode) if (p.localName === 'Fallback') return true; return false };
function paraText(p) {
  let out = '';
  (function walk(n) {
    for (const c of n.childNodes) {
      if (c.nodeType !== 1) continue;
      if (c.localName === 'Fallback' || (c !== p && c.localName === 'p')) continue;
      if (c.localName === 't') out += c.textContent;
      else if (c.localName === 'tab') out += '\t';
      else if (c.localName === 'br' || c.localName === 'cr') out += '\n';
      else walk(c);
    }
  })(p);
  return out;
}
async function rels(zip, path) {
  const i = path.lastIndexOf('/'), dir = path.slice(0, i + 1), d = await xml(zip, `${dir}_rels/${path.slice(i + 1)}.rels`), out = {};
  if (d) for (const r of named(d, 'Relationship')) {
    const t = attr(r, 'Target');
    out[attr(r, 'Id')] = { type: attr(r, 'Type'), path: new URL(t, 'http://x/' + dir).pathname.slice(1) };
  }
  return out;
}
async function readPptx(file, progress) {
  const zip = await unzip(file), pres = await xml(zip, 'ppt/presentation.xml');
  if (!pres) fail('This file is not a PowerPoint presentation.');
  const map = await rels(zip, 'ppt/presentation.xml');
  const order = named(pres, 'sldId').map(s => { for (const a of s.attributes) if (a.localName === 'id' && a.namespaceURI) return map[a.value]; return null }).filter(Boolean);
  tooLong(order.length, 'slide');
  const lines = d => named(d, 'p').filter(p => !inFallback(p)).map(paraText).filter(t => t.trim()).join('\n');
  const units = [];
  for (let i = 0; i < order.length; i++) {
    progress(i + 1, order.length);
    const d = await xml(zip, order[i].path);
    let text = d ? lines(d) : '';
    const note = Object.values(await rels(zip, order[i].path)).find(r => r.type.endsWith('/notesSlide'));
    if (note) {
      const nd = await xml(zip, note.path);
      const body = nd && named(nd, 'sp').find(s => named(s, 'ph').some(p => attr(p, 'type') === 'body'));
      const t = body && lines(body);
      if (t) text += `\n\nSpeaker notes:\n${t}`;
    }
    units.push({ n: i + 1, label: `slide ${i + 1}`, text });
  }
  return finish({ format: 'pptx', unit: 'slide', file: null }, units, order.length);
}
async function readDocx(file, progress) {
  const zip = await unzip(file), doc = await xml(zip, 'word/document.xml');
  if (!doc) fail('This file is not a Word document.');
  const styles = await xml(zip, 'word/styles.xml'), level = {};
  if (styles) for (const s of named(styles, 'style')) {
    const nm = named(s, 'name')[0], m = nm && /^heading (\d)$/i.exec(attr(nm, 'val'));
    if (m) level[attr(s, 'styleId')] = +m[1];
  }
  progress(1, 1);
  /* Word files store no reliable page numbers, so the source is the section heading. */
  const units = [{ label: 'Start', text: '' }];
  for (const p of named(doc, 'p')) {
    if (inFallback(p)) continue;
    const t = paraText(p); if (!t.trim()) continue;
    const st = named(p, 'pStyle')[0], lv = st ? level[attr(st, 'val')] : 0;
    if (lv && lv <= 3) units.push({ label: t.trim().slice(0, 90), text: t + '\n' });
    else units[units.length - 1].text += t + '\n';
  }
  const full = units.filter(u => u.text.trim()).map((u, i) => ({ ...u, n: i + 1 }));
  return finish({ format: 'docx', unit: 'section', file: null }, full.length ? full : [{ n: 1, label: 'Start', text: '' }]);
}

/* ---------- plain text ---------- */
function textUnits(text, md) {
  const units = [], src = clean(text);
  if (md && /^#{1,3} /m.test(src)) {
    let fence = false;
    for (const line of src.split('\n')) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      const m = !fence && /^#{1,3} +(.+?)#*\s*$/.exec(line);
      if (m || !units.length) units.push({ label: m ? m[1].trim().slice(0, 90) : 'Start', text: '' });
      units[units.length - 1].text += line + '\n';
    }
  } else {
    let cur = '';
    for (const para of src.split(/\n{2,}/)) {
      if (cur && cur.length + para.length > 3000) { units.push({ text: cur }); cur = '' }
      cur += (cur ? '\n\n' : '') + para;
    }
    if (cur) units.push({ text: cur });
  }
  return units.map((u, i) => ({ n: i + 1, label: u.label || `part ${i + 1}`, text: u.text }));
}
async function readText(file, progress, md) {
  tooBig(file, LIMITS.textMB);
  const buf = await file.arrayBuffer(), b = new Uint8Array(buf);
  let text;
  if (b[0] === 0xFF && b[1] === 0xFE) text = new TextDecoder('utf-16le').decode(buf);
  else if (b[0] === 0xFE && b[1] === 0xFF) text = new TextDecoder('utf-16be').decode(buf);
  else {
    if (b.subarray(0, 4096).includes(0)) fail('This is not a text file.');
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch (e) { text = new TextDecoder('windows-1252').decode(buf) }
  }
  if (!text.trim()) fail('This file is empty.');
  progress(1, 1);
  return finish({ format: md ? 'md' : 'txt', unit: 'section', file: null }, textUnits(text, md));
}

/* ---------- entry points ---------- */
const READERS = { pdf: readPdf, pptx: readPptx, docx: readDocx, txt: readText, md: (f, p) => readText(f, p, true), markdown: (f, p) => readText(f, p, true) };
export const SOURCES = {
  async file({ file }, progress = () => {}) {
    const ext = (/\.([a-z0-9]+)$/i.exec(file.name) || [])[1]?.toLowerCase();
    if (!file.size) fail('This file is empty.');
    if (ext === 'ppt' || ext === 'doc') fail(`The old .${ext} format can’t be read. Save the file as .${ext}x or PDF first.`);
    if (!READERS[ext]) fail('This type of file can’t be added. Use PDF, DOCX, PPTX, TXT or MD.');
    const r = await READERS[ext](file, progress);
    if (r.textStatus === 'none' && r.format !== 'pdf') fail('No text was found in this file. If it only has pictures, export it as PDF and add the PDF.');
    return { ...r, name: file.name.replace(/\.[^.]+$/, ''), bytes: file.size, hash: await digest(await file.arrayBuffer()) };
  },
  async text({ name, text }) {
    if (!text.trim()) fail('Paste some text first.');
    const data = new TextEncoder().encode(text);
    if (data.length > LIMITS.textMB * 1048576) fail(`This text is too long. The limit is ${LIMITS.textMB} MB.`);
    return { ...finish({ format: 'txt', unit: 'section', file: null }, textUnits(text, true)), name: name || 'Pasted text', bytes: data.length, hash: await digest(data) };
  }
};
async function digest(data) {
  try { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(x => x.toString(16).padStart(2, '0')).join('') } catch (e) { return null }
}

/* Group units into database documents well under the 256 KiB limit. */
export function packParts(units, max = 150000) {
  const enc = new TextEncoder(), parts = []; let cur = [], size = 0;
  for (const u of units) {
    const s = enc.encode(JSON.stringify(u)).length;
    if (cur.length && size + s > max) { parts.push(cur); cur = []; size = 0 }
    cur.push(u); size += s;
  }
  if (cur.length) parts.push(cur);
  return parts;
}
