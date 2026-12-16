/* Decks and cards made by the person: writing, importing from Anki or a list, editing, deleting. */
/* imports (written by dev/check.mjs) */
import { cardStats, cardsOf, decksOf, dropFromSession } from './cards.js';
import { $, S, clone, esc, ofCourse, pause, plain, plural, subj, uid } from './core.js';
import { wipe } from './data.js';
import { assets, dbTry, enqueue, errText, forgetUndo, noteHistory, write } from './db.js';
import { extend } from './extend.js';
import { render } from './nav.js';
import { saveSet } from './save.js';
import { cardText, fromText, missingPic, needGL } from './text.js';
import { area, ask, bindDrop, closeSheet, drawTex, dropField, editor, field, inp, on, sel, sheet, toast } from './ui.js';
const NOT_OPEN = 'This can’t be opened right now. Check your connection and try again.', INCOMPLETE = 'A card needs a question and an answer.';
const WRITE_TIP = 'Formulas: <b>$x^2$</b> or `Re = UL/ν`. Bold: **word**. Lists: start lines with a dash.';

function decksSheet(id) {
  const rows = decksOf(id).map(d => { const c = cardStats([d]); return `<div class="row file"><button class="grow" type="button" data-act="fcards" data-deck="${esc(d.id)}"><div class="t">${esc(d.name)}</div><div class="s">${plural(c.total, 'card')} · ${c.due} due</div></button><button class="ib" type="button" data-act="deckedit" data-id="${esc(d.id)}" aria-label="Edit ${esc(d.name)}">···</button></div>` }).join('');
  sheet(`${subj(id).code} flashcards`, `<div class="files">${rows}</div>`, null, { buttons: `<button class="btn pri grow" type="button" data-act="addcards" data-id="${esc(id)}">+ Add cards</button>` });
}
function deckSheet(id) {
  const d = S.decks[id];
  if (!d) return;
  editor({ col: 'decks', id, title: 'Deck', body: field('Name', inp('name', d.name, 'text', 'required')), read: (f, old) => f.name.trim() && { ...old, name: f.name.trim() }, what: x => `deck ${x.name}`, remove: () => deleteDeck(id, d) });
}
function deleteDeck(id, d) {
  const mine = Object.entries(S.cards).filter(([, c]) => c.deck === id).length;
  ask('Delete this deck?', `“${esc(d.name)}”, its ${plural(mine, 'card')} and your progress on them will be deleted. This can’t be undone.`, 'Delete deck', async () => {
    try {
      forgetUndo(h => (h.collection === 'decks' && h.docId === id) || (h.collection === 'cards' && (h.before || h.after || {}).deck === id));
      await wipe((c, i, x) => (c === 'decks' ? i === id : c === 'cards' ? x.deck === id : c === 'cardstate' && (S.cards[i] || {}).deck === id));
      toast('Deck deleted.');
      noteHistory(`Deleted deck “${d.name}” from ${subj(d.subject).code}`);
    } catch (e) { toast('Not fully deleted: check your connection and try again.') }
    render();
  });
}

/* ---------- adding cards. A = {subject, mode: write|import, target: deck id or "new", name, topic, read: what was read from a file, n: cards written} ---------- */
let A = null;
async function addCards(subject) {
  closeSheet();
  A = { subject, mode: 'write', target: (decksOf(subject).at(-1) || { id: 'new' }).id, name: 'My cards', topic: '', read: null, n: 0 };
  try { await needGL() } catch (e) { return toast(NOT_OPEN) }
  showAdd();
}
const deckPick = () => field('Deck', sel('cdeck', [['new', 'A new deck'], ...decksOf(A.subject).map(d => [d.id, d.name])], A.target)) + `<div id="cnew"${A.target === 'new' ? '' : ' hidden'}>${field('Name of the new deck', inp('cname', A.name))}</div>`;
function bindDeckPick() {
  $('#f-cdeck').onchange = e => { A.target = e.target.value; $('#cnew').hidden = A.target !== 'new' };
  $('#f-cname').oninput = e => { A.name = e.target.value };
}
function showAdd() {
  const title = `Add cards to ${subj(A.subject).code}`, tabs = `<div class="kinds">${[['write', 'Write'], ['import', 'Import']].map(([k, l]) => `<button type="button" class="${A.mode === k ? 'on' : ''}" aria-pressed="${A.mode === k}" data-do="mode" data-cm="${k}">${l}</button>`).join('')}</div>`;
  if (A.read) return showRead();
  if (A.mode === 'write') {
    sheet(title, `${tabs}${deckPick()}${field('Question', area('front', ''))}${field('Answer', area('back', ''))}${field('Topic (optional)', inp('topic', A.topic))}<div class="note">${WRITE_TIP}</div><div class="note" id="cmsg" role="status"></div>`, addOne, { submit: 'Add card' });
    bindDeckPick();
    $('#sf').addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); $('#sf').requestSubmit() } });
  } else {
    sheet(title, `${tabs}${dropField('f-cfile', 'Choose an Anki deck or a list', '.apkg from Anki, or .txt, .csv, .tsv. 1000 cards at a time.', '.apkg,.txt,.csv,.tsv')}
      <div class="note">In Anki: File &gt; Export, choose your deck and “Anki Deck Package (.apkg)”. Your review dates in Anki are not taken over: cards start as new.</div>
      ${field('Or paste a list', '<textarea id="f-clist" placeholder="One card per line:&#10;question, then a tab or ; and the answer"></textarea>')}<div class="acts"><button class="btn" type="button" id="cread">Read the list</button></div><div class="note" id="cmsg" role="status"></div>`);
    bindDrop('f-cfile', ([f]) => readIn(I => I.readCards(f, t => fromText(t)), f.name.replace(/\.[^.]+$/, ''), `Imported from ${f.name}`));
    $('#cread').onclick = () => { const t = $('#f-clist').value; if (!t.trim()) return toast('Paste a list first.'); readIn(I => I.readList(t, x => fromText(x)), 'Imported cards', 'Imported from a pasted list') };
  }
  on('mode', b => { A.mode = b.dataset.cm; showAdd() });
}
const deckName = other => (A.name || '').trim() || other;
async function addOne(f) {
  if (!f.front.trim() || !f.back.trim()) return toast(INCOMPLETE);
  if (A.busy) return;
  const a = A;
  a.busy = true;
  a.topic = f.topic.trim();
  try {
    a.target = await saveSet({ subject: a.subject, base: { origin: 'manual' }, cards: { target: a.target, name: deckName('My cards'), source: 'Written by hand', list: [{ front: fromText(f.front), back: fromText(f.back), topic: a.topic || 'General' }] } });
    a.n++;
    render();
    if (A === a && $('#f-front')) {
      const s = $('#f-cdeck');
      if (s.value === 'new') s.append(new Option(S.decks[a.target].name, a.target));
      s.value = a.target;
      $('#cnew').hidden = true;
      $('#f-front').value = $('#f-back').value = '';
      $('#f-front').focus();
      $('#cmsg').textContent = `${plural(a.n, 'card')} added. Write the next one, or close.`;
    }
  } catch (e) { toast(errText(e, 'Not saved. Check your connection and try again: your text is still here.')) }
  a.busy = false;
}
/* Reads a file or a list, leaves out cards the course already has, then shows what was found. */
async function readIn(read, name, source) {
  const a = A, say = (cls, t) => { const m = $('#cmsg'); if (m) { m.className = cls; m.textContent = t } };
  say('note', 'Reading the cards…');
  await pause(30);
  try {
    const I = await import('./lib/anki.js'), r = await read(I);
    if (A !== a || !$('#cmsg')) return;
    const key = h => plain(h).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ') + (/\{\{picture:|<img/.test(h) ? h : ''), seen = new Set(ofCourse('cards', a.subject).filter(c => S.decks[c.deck]).map(c => key(c.front)));
    const cards = r.cards.filter(c => { const k = key(c.front); return !seen.has(k) && seen.add(k) }), decks = [...new Set(cards.map(c => c.deck))];
    if (!cards.length) throw { user: true, message: 'All these cards are already in this course.' };
    a.read = { ...r, cards, dup: r.cards.length - cards.length, source, max: I.MAX, decks, off: new Set() };
    a.target = 'new';
    a.name = (decks.length === 1 && decks[0] ? decks[0].split('::').pop() : name).slice(0, 80);
    showAdd();
  } catch (e) { say('bad-t', e && e.user ? e.message : errText(e, 'This file can’t be read. Export it again from Anki and try once more.')) }
}
const PIC = /\{\{picture:([^}]+)\}\}/g;
function showRead() {
  const r = A.read, chosen = () => r.cards.filter(c => !r.off.has(c.deck)), count = (n, w, t) => (n ? `${plural(n, w)} ${t}` : '');
  const notes = [count(r.dup, 'card', 'already in this course or repeated: left out.'), count(r.skipped['image occlusion'], 'image occlusion card', 'can’t be imported yet.'), count(r.skipped.empty, 'incomplete card', 'left out.')].filter(Boolean).join(' ');
  sheet('Check the import', `${r.decks.length > 1 ? `<fieldset class="mk-set"><legend class="lab">Decks to import</legend><div class="pickl">${r.decks.map((d, i) => `<label class="tick"><input type="checkbox" data-d="${i}" checked> ${esc(d.replace(/::/g, ' › ') || 'No deck')} <span class="note">${r.cards.filter(c => c.deck === d).length}</span></label>`).join('')}</div></fieldset>` : ''}${deckPick()}${notes ? `<div class="note">${notes}</div>` : ''}
    <div class="sec"><span class="lab">First cards</span><div id="csample" class="files"></div></div><div class="warn-t" id="cmsg" role="status"></div>`, null, { buttons: '<button class="btn pri grow" type="button" id="cgo"></button><button class="btn" type="button" id="cback">Back</button>' });
  bindDeckPick();
  const paint = () => {
    const l = chosen(), over = l.length > r.max.cards;
    $('#cgo').textContent = `Import ${plural(l.length, 'card')}`;
    $('#cgo').disabled = !l.length || over;
    $('#cmsg').textContent = over ? `At most ${r.max.cards} cards at a time. ${r.decks.length > 1 ? 'Untick some decks, then import the others afterwards.' : 'In Anki, export smaller decks.'}` : '';
    $('#csample').innerHTML = l.slice(0, 3).map(c => `<div class="mk-item"><div class="mk-q">${c.front}</div><div class="rich">${c.back}</div></div>`).join('').replace(PIC, '<i>[picture]</i>');
    drawTex($('#csample'));
  };
  for (const x of document.querySelectorAll('#sf [data-d]')) x.onchange = () => { r.off[x.checked ? 'delete' : 'add'](r.decks[+x.dataset.d]); paint() };
  $('#cback').onclick = () => { A.read = null; showAdd() };
  $('#cgo').onclick = () => importCards(chosen(), paint);
  paint();
}
async function importCards(l, again) {
  const a = A, r = a.read, b = $('#cgo'), say = t => { if (b.isConnected) b.textContent = t }, up = new Map();
  b.disabled = $('#cback').disabled = true;
  const names = [...new Set(l.flatMap(c => [...(c.front + c.back).matchAll(PIC)].map(m => m[1])))], wanted = assets ? names.slice(0, r.max.pictures) : [];
  try {
    for (const [i, nm] of wanted.entries()) {
      say(`Pictures ${i + 1} of ${wanted.length}…`);
      const p = await r.picture(decodeURIComponent(nm)).catch(() => null);
      /* One bad picture is left out; a full storage stops everything. */
      if (p) try { up.set(nm, (await dbTry(() => assets.upload(p, { type: p.type }))).id) } catch (e) { if (e && ['quota_or_state', 'rate_limited'].includes(e.code)) throw e }
    }
    const lost = names.length - up.size, pics = h => h.replace(PIC, (_, nm) => (up.has(nm) ? `<img src="/_blob/${up.get(nm)}" alt="">` : missingPic));
    await saveSet({ subject: a.subject, base: { origin: 'imported' }, pictures: [...up.values()], say: (i, n) => say(`Saving ${i} of ${n}…`), cards: { target: a.target, name: deckName('Imported cards'), source: r.source, list: l.map(c => ({ front: pics(c.front), back: pics(c.back), topic: c.topic || 'General' })) } });
    if (A === a) closeSheet();
    render();
    enqueue(() => toast(`Imported ${plural(l.length, 'card')}.${lost ? ` ${plural(lost, 'picture')} could not be added.` : ''}`, true));
  } catch (e) {
    for (const i of up.values()) assets.delete(i).catch(() => {});
    render();
    if (!b.isConnected) return toast('The import failed and nothing was kept. Try again.');
    again();
    $('#cback').disabled = false;
    $('#cmsg').textContent = errText(e, 'Nothing was imported. Check your connection and try again.');
  }
}

/* ---------- one card ---------- */
async function cardSheet(id) {
  const c = S.cards[id];
  if (!c) return;
  try { await needGL() } catch (e) { return toast(NOT_OPEN) }
  const q = cardText(c.front), a = cardText(c.back), deck = S.decks[c.deck], name = `a card in “${(deck || {}).name || 'flashcards'}”`;
  editor({
    col: 'cards', id, title: 'Edit card',
    body: `${field('Question', area('front', q.text))}${field('Answer', area('back', a.text))}${field('Topic', inp('topic', c.topic))}<div class="note">${WRITE_TIP}${q.keep.length + a.keep.length ? ' Marks such as [[1]] stand for a picture, a table or an index: keep them where they should appear.' : ''}</div>`,
    read: (f, old) => {
      if (!f.front.trim() || !f.back.trim()) return toast(INCOMPLETE);
      const same = f.front.trim() === q.text && f.back.trim() === a.text;
      return { ...old, ...(same ? {} : { front: fromText(f.front, q.keep), back: fromText(f.back, a.keep) }), topic: f.topic.trim() || 'General' };
    },
    what: () => name,
    remove: () => {
      closeSheet();
      dropFromSession(id);
      const group = uid('g');
      if (deck) write('decks', c.deck, { ...clone(deck), cardCount: Math.max(0, cardsOf(c.deck).length - 1) }, `Deleted ${name}`, { group });
      write('cards', id, null, `Deleted ${name}`, { group });
      toast('Card deleted.', true);
    }
  });
}
extend({ actions: { decks: d => decksSheet(d.id), deckedit: d => deckSheet(d.id), addcards: d => addCards(d.id), cardedit: d => cardSheet(d.id) } });
