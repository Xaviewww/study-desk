/* Study Desk: reads flashcards made elsewhere and returns them cleaned, ready to check.
   - Anki packages (.apkg), old and new format, with pictures, formulas and cloze cards
   - lists: Anki "Notes in plain text", CSV, TSV, or text pasted from Quizlet or a spreadsheet
   Returns {cards: [{front, back, topic, deck}], skipped: {reason: n}, picture(name) -> Blob|null}
   front and back are safe HTML. A picture is left as the mark {{picture:NAME}} for the app to fill in. */
import { jszip, ImportError } from './import.js';

const fail = m => { throw new ImportError(m) };
const here = p => new URL(p, import.meta.url).href;
export const MAX = { fileMB: 150, cards: 1000, pictures: 300, pictureMB: 5 };

/* ---------- cleaning: the result is written again from an allowed list, nothing is copied ---------- */
const escT = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const KEEP = { b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', sub: 'sub', sup: 'sup', ul: 'ul', ol: 'ol', li: 'li', table: 'table', tr: 'tr', td: 'td', th: 'th', code: 'code', pre: 'code', kbd: 'code' };
const BLOCK = new Set(['div', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'section', 'center', 'dl', 'dd', 'dt']);
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'audio', 'video', 'svg', 'math', 'input', 'button', 'select', 'textarea', 'template', 'noscript', 'title', 'head']);
const texSpan = (t, block) => block ? `<div class="tex">${escT(t.trim())}</div>` : `<span class="texi">${escT(t.trim())}</span>`;
/* \( \), \[ \], and Anki's older [latex], [$], [$$] become formulas. */
export function formulas(html) {
  return html.replace(/\\\[([\s\S]+?)\\\]|\[\$\$\]([\s\S]+?)\[\/\$\$\]|\\\(([\s\S]+?)\\\)|\[\$\]([\s\S]+?)\[\/\$\]|\[latex\]([\s\S]+?)\[\/latex\]/gi, (_, a, b, c, d, e) => {
    const raw = a ?? b ?? c ?? d ?? e, block = a != null || b != null;
    const t = raw.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/^\s*\$+|\$+\s*$/g, '');
    return t.trim() ? texSpan(t, block) : '';
  });
}
export function cleanHtml(html) {
  const src = String(html || '').replace(/\[sound:[^\]]*\]/gi, '').replace(/\[anki:play:[^\]]*\]/gi, '')
    .replace(/<anki-mathjax([^>]*)>([\s\S]*?)<\/anki-mathjax>/gi, (_, a, t) => /block\s*=\s*"?true/i.test(a) ? `\\[${t}\\]` : `\\(${t}\\)`);
  const body = new DOMParser().parseFromString(src, 'text/html').body;
  let out = '';
  (function walk(n) {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { out += escT(c.data.replace(/ /g, ' ')); continue }
      if (c.nodeType !== 1) continue;
      const t = c.localName;
      if (DROP.has(t)) continue;
      if (t === 'br' || t === 'hr') out += '<br>';
      else if (t === 'img') { const s = (c.getAttribute('src') || '').trim(); let nm = s; try { nm = decodeURIComponent(s) } catch (e) { /* keep as it is */ } out += s && !/^[a-z]+:/i.test(s) ? `{{picture:${encodeURIComponent(nm)}}}` : '<i>[picture not available]</i>' }
      else if (KEEP[t]) { out += KEEP[t] === 'code' ? '<span class="f">' : `<${KEEP[t]}>`; walk(c); out += KEEP[t] === 'code' ? '</span>' : `</${KEEP[t]}>` }
      else if (BLOCK.has(t)) { if (out && !/(<br>|<\/(ul|ol|table)>)$/.test(out)) out += '<br>'; walk(c); out += '<br>' }
      else walk(c);
    }
  })(body);
  return formulas(out).replace(/(?:\s*<br>\s*){3,}/g, '<br><br>').replace(/^(?:\s|<br>)+|(?:\s|<br>)+$/g, '').trim();
}
const isEmpty = h => !h.replace(/<(?!span class="texi"|div class="tex")[^>]+>/g, '').trim();

/* ---------- cloze: "{{c1::answer::hint}}" ---------- */
function cloze(text, n, reveal) {
  const re = /\{\{c(\d+)::((?:(?!\{\{c\d+::|\}\})[\s\S])*?)(?:::((?:(?!\{\{c\d+::|\}\})[\s\S])*?))?\}\}/g;
  let prev, hit = false;
  do {
    prev = text;
    text = text.replace(re, (_, k, a, hint) => { if (+k !== n) return a; hit = true; return reveal ? `<b>${a}</b>` : `<b>[${hint || '…'}]</b>` });
  } while (text !== prev);
  return hit ? text : null;
}

/* ---------- libraries ---------- */
const scripts = {};
function script(src, name) {
  return scripts[src] || (scripts[src] = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = here(src);
    s.onload = () => ok(window[name]); s.onerror = () => { delete scripts[src]; no(new Error(src)) };
    document.head.appendChild(s);
  }));
}
/* Just enough of the protobuf format for the list of pictures of new packages. */
function mediaNames(b) {
  const names = []; let i = 0;
  const varint = () => { let v = 0, m = 1, x; do { x = b[i++]; v += (x & 127) * m; m *= 128 } while (x & 128 && i < b.length); return v };
  while (i < b.length) {
    const tag = varint(); if ((tag & 7) !== 2) break;
    const len = varint(), end = i + len; let name = '';
    if (tag >> 3 === 1) while (i < end) {
      const t = varint(), w = t & 7;
      if (w === 0) varint();
      else if (w === 2) { const l = varint(); if (t >> 3 === 1) name = new TextDecoder().decode(b.subarray(i, i + l)); i += l }
      else break;
    }
    i = end; names.push(name);
  }
  return names;
}

/* ---------- .apkg ---------- */
export async function readPackage(file) {
  if (file.size > MAX.fileMB * 1048576) fail(`This file is ${(file.size / 1048576).toFixed(0)} MB. The limit is ${MAX.fileMB} MB. In Anki, export one deck at a time.`);
  const Zip = await jszip(); let zip;
  try { zip = await Zip.loadAsync(await file.arrayBuffer()) } catch (e) { fail('This file can’t be opened. In Anki, choose File > Export and the format “Anki Deck Package (.apkg)”.') }
  const bytes = async p => zip.file(p) ? zip.file(p).async('uint8array') : null;
  let raw = await bytes('collection.anki21b'), modern = !!raw, Z = null;
  if (modern) { Z = await script('../../vendor/fzstd.min.js', 'fzstd'); raw = Z.decompress(raw) }
  else raw = await bytes('collection.anki21') || await bytes('collection.anki2');
  if (!raw) fail('No Anki cards were found in this file.');
  const init = await script('../../vendor/sql-asm.min.js', 'initSqlJs'), SQL = await init();
  let db; const skipped = {}, cards = [], skip = why => { skipped[why] = (skipped[why] || 0) + 1 };
  try {
    db = new SQL.Database(raw);
    const q = s => { const r = db.exec(s)[0]; return r ? r.values : [] };
    const tables = new Set(q("SELECT name FROM sqlite_master WHERE type='table'").map(r => r[0])), types = {}, decks = {};
    if (tables.has('notetypes')) {
      for (const [id, name] of q('SELECT CAST(id AS TEXT), name FROM notetypes')) types[id] = { name };
      for (const [id, name] of q('SELECT CAST(id AS TEXT), name FROM decks')) decks[id] = String(name).split('\x1f').join('::');
    } else {
      const [m, d] = q('SELECT models, decks FROM col')[0];
      for (const x of Object.values(JSON.parse(m))) types[String(x.id)] = { name: x.name, cloze: x.type === 1 };
      for (const x of Object.values(JSON.parse(d))) decks[String(x.id)] = x.name;
    }
    const st = db.prepare('SELECT c.ord, CAST(CASE WHEN c.odid != 0 THEN c.odid ELSE c.did END AS TEXT), CAST(n.mid AS TEXT), n.flds, n.tags FROM cards c JOIN notes n ON n.id = c.nid ORDER BY c.nid, c.ord');
    while (st.step()) {
      const [ord, did, mid, flds, tags] = st.get(), f = String(flds).split('\x1f'), type = types[mid] || { name: '' };
      if (/occlusion/i.test(type.name) || /\{\{c\d+::image-occlusion/.test(f[0])) { skip('image occlusion'); continue }
      let front, back; const isCloze = type.cloze || /\{\{c\d+::/.test(f[0]);
      if (isCloze) {
        const i = f.findIndex(x => /\{\{c\d+::/.test(x)), t = i < 0 ? null : cloze(f[i], ord + 1, false);
        if (t === null) { skip('empty'); continue }
        front = t; back = cloze(f[i], ord + 1, true) + f.filter((x, k) => k !== i && x.trim()).map(x => `<div>${x}</div>`).join('');
      } else if (ord > 0) { front = f[1] || ''; back = f[0] }
      else { front = f[0]; back = (f[1] || '') + f.slice(2).filter(x => x.trim()).map(x => `<div>${x}</div>`).join('') }
      front = cleanHtml(front); back = cleanHtml(back);
      if (isEmpty(front) || isEmpty(back)) { skip('empty'); continue }
      const deck = decks[did] || 'Anki', tag = String(tags || '').trim().split(/\s+/)[0];
      cards.push({ front, back, deck, topic: (deck.includes('::') ? deck.split('::').pop() : tag.split('::').pop().replace(/_/g, ' ') || deck).slice(0, 60) });
    }
    st.free();
  } catch (e) { if (e && e.user) throw e; fail('The cards in this file can’t be read. In Anki, export the deck again and tick “Support older Anki versions”.') }
  finally { if (db) db.close() }
  if (!cards.length) fail(skipped['image occlusion'] ? 'This deck only has image occlusion cards, which can’t be imported yet.' : /* placeholder note of new packages is dropped with "empty" */ 'No cards were found in this deck.');

  const index = new Map(); let media = await bytes('media');
  try {
    if (media && media[0] === 0x28 && media[1] === 0xB5) { Z = Z || await script('../../vendor/fzstd.min.js', 'fzstd'); mediaNames(Z.decompress(media)).forEach((n, i) => index.set(n.normalize('NFC'), String(i))) }
    else if (media && media.length) for (const [k, n] of Object.entries(JSON.parse(new TextDecoder().decode(media)))) index.set(String(n).normalize('NFC'), k);
  } catch (e) { /* cards stay usable without their pictures */ }
  const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
  return {
    cards, skipped,
    async picture(name) {
      const key = index.get(name.normalize('NFC')), type = TYPES[(/\.([a-z]+)$/i.exec(name) || [])[1]?.toLowerCase()];
      if (key === undefined || !type) return null;
      let b = await bytes(key); if (!b) return null;
      if (b[0] === 0x28 && b[1] === 0xB5 && b[2] === 0x2F && b[3] === 0xFD) { Z = Z || await script('../../vendor/fzstd.min.js', 'fzstd'); b = Z.decompress(b) }
      return b.length && b.length <= MAX.pictureMB * 1048576 ? new Blob([b], { type }) : null;
    }
  };
}

/* ---------- lists ---------- */
function rows(text, sep) {
  const out = []; let row = [], cur = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++ } else quoted = false } else cur += c }
    else if (c === '"' && !cur) quoted = true;
    else if (text.startsWith(sep, i)) { row.push(cur); cur = ''; i += sep.length - 1 }
    else if (c === '\n') { row.push(cur); out.push(row); row = []; cur = '' }
    else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); out.push(row) }
  return out.filter(r => r.some(x => x.trim()));
}
const SEPS = { tab: '\t', comma: ',', semicolon: ';', pipe: '|', colon: ':', space: ' ' };
/* toHtml: turns plain text into safe HTML (the app's own writing rules). */
export function readList(text, toHtml) {
  const head = {}; let src = text.replace(/^﻿/, '');
  for (let m; (m = /^#([a-z ]+):(.*)\r?(?:\n|$)/i.exec(src));) { head[m[1].trim().toLowerCase()] = m[2].trim(); src = src.slice(m[0].length) }
  if (!src.trim()) fail('This list is empty.');
  let sep = head.separator ? SEPS[head.separator.toLowerCase()] || head.separator : null;
  if (!sep) {
    const lines = src.split('\n').filter(l => l.trim()).slice(0, 50);
    sep = ['\t', ';', '|', ' - ', ' – ', ','].find(s => lines.filter(l => l.includes(s)).length >= lines.length * 0.8);
    if (!sep) fail('No cards were recognised. Write one card per line, with a tab or a semicolon between the question and the answer.');
  }
  const html = /^true$/i.test(head.html || ''), col = n => head[n] ? +head[n] - 1 : -1, special = ['guid column', 'notetype column', 'deck column', 'tags column'].map(col).filter(n => n >= 0);
  const skipped = {}, cards = [], deckCol = col('deck column'), tagCol = col('tags column');
  for (const r of rows(src, sep)) {
    const f = r.filter((_, i) => !special.includes(i)), deck = deckCol >= 0 ? r[deckCol] : head.deck || '', tag = tagCol >= 0 ? (r[tagCol] || '').trim().split(/\s+/)[0] : '';
    const base = { deck, topic: (deck.includes('::') ? deck.split('::').pop() : tag.split('::').pop().replace(/_/g, ' ')).slice(0, 60) };
    const conv = x => html ? cleanHtml(x) : toHtml(x.trim());
    if (/\{\{c\d+::/.test(f[0] || '')) {
      for (const n of new Set([...f[0].matchAll(/\{\{c(\d+)::/g)].map(m => +m[1]))) {
        const rest = f.slice(1).filter(x => x.trim());
        if (html) cards.push({ ...base, front: cleanHtml(cloze(f[0], n, false)), back: cleanHtml(cloze(f[0], n, true) + rest.map(x => `<div>${x}</div>`).join('')) });
        else { const t = reveal => cloze(f[0], n, reveal).replace(/<\/?b>/g, '**'); cards.push({ ...base, front: toHtml(t(false)), back: toHtml([t(true), ...rest].join('\n')) }) }
      }
      continue;
    }
    const front = conv(f[0] || ''), back = conv(f.slice(1).filter(x => x.trim()).join(html ? '<br>' : '\n'));
    if (isEmpty(front) || isEmpty(back)) { skipped.empty = (skipped.empty || 0) + 1; continue }
    cards.push({ ...base, front, back });
  }
  if (!cards.length) fail('No complete card was found. Each line needs a question and an answer.');
  return { cards, skipped, picture: async () => null };
}
export async function readCards(file, toHtml) {
  const ext = (/\.([a-z0-9]+)$/i.exec(file.name) || [])[1]?.toLowerCase();
  if (ext === 'apkg') return readPackage(file);
  if (ext === 'colpkg') fail('This is a full Anki backup. In Anki, export one deck as “Anki Deck Package (.apkg)” instead.');
  if (!['txt', 'csv', 'tsv'].includes(ext)) fail('Use an Anki file (.apkg) or a list (.txt, .csv or .tsv).');
  if (file.size > 5 * 1048576) fail('This list is too long. The limit is 5 MB.');
  const buf = await file.arrayBuffer(); let t;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch (e) { t = new TextDecoder('windows-1252').decode(buf) }
  return readList(t, toHtml);
}
