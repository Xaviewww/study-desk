/* Study Desk: writes everything into one .zip and reads it back.
   data.json holds the records; files/ holds the original PDFs and pictures.
   A backup may come from someone else, so everything read is checked and card text is written again from an allowed list. */
import { jszip, ImportError } from './import.js';
import { SCHEMA, COLS, isDay, isTime } from '../schema.js';
const fail = m => { throw new ImportError(m) };
export const FORMAT = 1;
const EXT = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };

export async function pack({ collections, parts, files }) {
  const Zip = await jszip(), zip = new Zip(), list = [];
  for (const f of files) { const path = `files/${f.id}.${EXT[f.blob.type] || 'bin'}`; zip.file(path, f.blob, { compression: 'STORE' }); list.push({ id: f.id, path, type: f.blob.type }) }
  zip.file('data.json', JSON.stringify({ app: 'study-desk', format: FORMAT, createdAt: new Date().toISOString(), collections, parts, files: list }), { compression: 'DEFLATE' });
  return zip.generateAsync({ type: 'blob' });
}

/* ---------- checking what is read ---------- */
export const goodId = s => typeof s === 'string' && /^[\w\-.~:@+]{1,180}$/.test(s) && !/^\.+$/.test(s);
const escT = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const TAGS = { p: 'p', ul: 'ul', ol: 'ol', li: 'li', b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', sub: 'sub', sup: 'sup', table: 'table', tbody: '', thead: '', tr: 'tr', td: 'td', th: 'th' };
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'noscript', 'title', 'textarea', 'select', 'button', 'input']);
export function safeHtml(html) {
  let out = '';
  (function walk(n) {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { out += escT(c.data); continue }
      if (c.nodeType !== 1 || DROP.has(c.localName)) continue;
      const t = c.localName, cls = ['f', 'texi', 'tex'].find(x => c.classList.contains(x));
      if (t === 'br') out += '<br>';
      else if (t === 'img') { const m = /^\/_blob\/(\w+)$/.exec(c.getAttribute('src') || ''); out += m ? `<img src="/_blob/${m[1]}" alt="">` : '' }
      else if ((t === 'span' || t === 'div') && cls) { out += `<${t} class="${cls}">`; walk(c); out += `</${t}>` }
      else if (TAGS[t]) { out += `<${TAGS[t]}>`; walk(c); out += `</${TAGS[t]}>` }
      else if (t === 'div') { if (out) out += '<br>'; walk(c) }
      else walk(c);
    }
  })(new DOMParser().parseFromString(String(html || ''), 'text/html').body);
  return out;
}
const TIME = new Set(['start', 'end', 'time', 'date', 'endDate', 'toDate', 'firstDate', 'lastDate', 'due', 'last', 'week', 'ts', 'createdAt', 'addedAt', 'doneAt', 'calendarEnd']);
const NUMBER = new Set(['order', 'plannedH', 'actualH', 'effortH', 'durationMin', 'weekday', 'mornings', 'cardCount', 'examCount', 'reps', 'lapses', 'ease', 'intervalDays', 'reviewCount', 'bytes', 'unitCount', 'emptyUnits', 'weeklyCapacityH', 'dayMaxH', 'behindHours', 'placedShortDays', 'spikeFactor', 'unevenWeekFactor', 'crossWeeks', 'n']);
const LINK = new Set(['url', 'planDocUrl']);
export function cleanDoc(v, key = '', depth = 0) {
  if (depth > 20) return null;
  if (Array.isArray(v)) return v.slice(0, 20000).map(x => cleanDoc(x, key, depth + 1));
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) if (k !== '__proto__' && k !== 'constructor') o[k] = cleanDoc(x, k, depth + 1); return o }
  if (v === null || typeof v === 'boolean') return v;
  if (TIME.has(key)) return typeof v === 'string' && /^[\d\-:.TZ+]{1,40}$/.test(v) && (isDay(v) || isTime(v) || !isNaN(Date.parse(v))) ? v : null;
  if (NUMBER.has(key)) return typeof v === 'number' && isFinite(v) ? v : null;
  if (LINK.has(key)) return typeof v === 'string' && /^https:\/\//i.test(v) ? v : '';
  if (key === 'front' || key === 'back') return safeHtml(v);
  return typeof v === 'number' ? (isFinite(v) ? v : null) : typeof v === 'string' ? v : null;
}
const valid = (c, d) => Object.hasOwn(SCHEMA, c) && (!SCHEMA[c].valid || SCHEMA[c].valid(d));
export async function unpack(file) {
  const Zip = await jszip(); let zip, d;
  try { zip = await Zip.loadAsync(await file.arrayBuffer()) } catch (e) { fail('This file can’t be opened. Choose a Study Desk backup, a file that ends with .zip.') }
  const f = zip.file('data.json'); if (!f) fail('This is not a Study Desk backup.');
  try { d = JSON.parse(await f.async('string')) } catch (e) { fail('This backup is damaged and can’t be read.') }
  if (!d || d.app !== 'study-desk' || !d.collections || typeof d.collections !== 'object') fail('This is not a Study Desk backup.');
  if (!(d.format <= FORMAT)) fail('This backup was made by a newer version of Study Desk.');
  const collections = {}, parts = {}, files = new Map(); let skipped = 0;
  for (const c of COLS) {
    collections[c] = {};
    for (const [id, doc] of Object.entries(d.collections[c] || {})) if (goodId(id) && doc && typeof doc === 'object' && !Array.isArray(doc)) {
      const x = cleanDoc(doc);
      if (!valid(c, x)) { skipped++; continue }
      if (c === 'history' && x.collection && [x.before, x.after].some(b => b && !valid(x.collection, b))) x.undone = true;
      if (c === 'meta' && Array.isArray(x.studyHours)) x.studyHours = x.studyHours.filter(h => h && isTime(h.start) && isTime(h.end) && Array.isArray(h.weekdays));
      if (c === 'subjects' && !/^#[0-9a-f]{3,8}$/i.test(x.color)) x.color = '#7A8894';
      collections[c][id] = x;
    } else skipped++;
  }
  for (const [id, list] of Object.entries(d.parts || {})) if (collections.materials[id] && Array.isArray(list)) parts[id] = list.map(x => cleanDoc(x)).filter(x => x && Array.isArray(x.units));
  for (const x of Array.isArray(d.files) ? d.files : []) if (x && /^\w{1,64}$/.test(x.id) && EXT[x.type] && zip.file(String(x.path))) files.set(x.id, { type: x.type, get: async () => new Blob([await zip.file(x.path).async('uint8array')], { type: x.type }) });
  return { skipped, createdAt: cleanDoc(d.createdAt, 'ts') || '', collections, parts, files };
}
