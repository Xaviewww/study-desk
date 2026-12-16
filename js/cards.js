/* Flashcards: decks, spaced repetition and the review screen. Writing, importing and editing cards is in cards-edit.js. */
/* imports (written by dev/check.mjs) */
import { $, S, V, byOrder, esc, fmtD, list, n2d, ofCourse, plural, subj, today, todayN } from './core.js';
import { write } from './db.js';
import { extend } from './extend.js';
import { srcLink } from './library.js';
import { goInto, render } from './nav.js';
import { chip, closeSheet, drawTex, empty, pct } from './ui.js';
export const decksOf = id => ofCourse('decks', id).sort(byOrder);
export const cardsOf = deck => list('cards').filter(c => c.deck === deck).sort(byOrder);
/* A card never seen is due. Without its deck, a card is not shown (it is still being saved or deleted). */
const isDue = (id, t = today()) => { const s = S.cardstate[id]; return !s || !s.due || s.due <= t };
export function cardStats(decks) {
  const ids = new Set(decks.map(d => d.id)), t = today(), out = { decks: ids.size, total: 0, due: 0, known: 0, seen: 0 };
  for (const [id, c] of Object.entries(S.cards)) if (ids.has(c.deck)) {
    const s = S.cardstate[id] || {};
    out.total++;
    if (isDue(id, t)) out.due++;
    if (s.known) out.known++;
    if (s.reviewCount) out.seen++;
  }
  return { ...out, pct: Math.round(pct(out.known, out.total)) };
}

/* ---------- a review session: V.fc = {deck, subject, topic, hy, cram, queue, pos, flipped, typed, reviewed} ---------- */
const chosen = F => cardsOf(F.deck).filter(c => (F.topic === 'all' || c.topic === F.topic) && (!F.hy || c.highYield));
/* Longest overdue first. cram: every card, due or not. */
function build(F, cram) {
  const due = c => (S.cardstate[c.id] || {}).due || '';
  F.queue = chosen(F).filter(c => cram || isDue(c.id)).sort((a, b) => due(a).localeCompare(due(b)) || byOrder(a, b)).map(c => c.id);
  Object.assign(F, { pos: 0, flipped: false, typed: '', cram: !!cram });
  render();
}
/* SM-2, the method Anki is based on: "again" starts over, the others stretch the interval. Known from 21 days on. */
function grade(g) {
  const F = V.fc, id = F && F.queue[F.pos];
  if (!id) return;
  const s = { reps: 0, lapses: 0, ease: 2.5, intervalDays: 0, reviewCount: 0, ...S.cardstate[id] }, t = todayN(), again = g === 'again';
  const ease = Math.max(1.3, s.ease + { again: -0.2, hard: -0.15, good: 0, easy: 0.15 }[g]), reps = again ? 0 : s.reps + 1;
  let days = 0;
  if (reps === 1) days = g === 'easy' ? 3 : 1;
  else if (reps === 2) days = g === 'hard' ? 3 : 6;
  else if (reps) days = Math.max(1, Math.round((s.intervalDays || 1) * (g === 'hard' ? 1.2 : ease) * (g === 'easy' ? 1.3 : 1)));
  if (again) F.queue.push(id);
  Object.assign(F, { pos: F.pos + 1, flipped: false, typed: '', reviewed: F.reviewed + 1 });
  write('cardstate', id, { reps, lapses: s.lapses + (again ? 1 : 0), ease: Math.round(ease * 1000) / 1000, intervalDays: days, due: n2d(t + days), reviewCount: s.reviewCount + 1, lastGrade: g, last: n2d(t), known: days >= 21 }, '', { silent: true });
}
/* Takes a deleted card out of the session that is open. */
export function dropFromSession(id) {
  const F = V.fc;
  if (F) Object.assign(F, { queue: F.queue.filter((x, i) => x !== id || i < F.pos), flipped: false, typed: '' });
}
/* "w24" is the winter exam 2024, "s25" the summer one. */
const yearTag = y => { const m = /^([ws])(\d\d)$/.exec(y); return m ? `${m[1] === 'w' ? 'WS' : 'SS'} ${m[2]}` : String(y) };

function draw() {
  const F = V.fc;
  if (!F) return empty('No deck selected.');
  const all = chosen(F).length, topics = [...new Set(cardsOf(F.deck).map(c => c.topic))];
  const top = `<div class="wkbar"><button class="ib" data-act="subject" data-id="${esc(F.subject)}">‹ ${esc(subj(F.subject).code)}</button><span class="ttl">${esc((S.decks[F.deck] || {}).name || 'Flashcards')}</span></div>
    <div class="fc-filters"><select data-fc="topic">${['all', ...topics].map(x => `<option value="${esc(x)}"${F.topic === x ? ' selected' : ''}>${x === 'all' ? 'All topics' : esc(x)}</option>`).join('')}</select><label><input type="checkbox" data-fc="hy"${F.hy ? ' checked' : ''}>High-yield</label><span class="note">${plural(all, 'card')}</span></div>`;
  if (F.pos >= F.queue.length) {
    const due = chosen(F).filter(c => isDue(c.id)).length;
    return `<div class="stack">${top}
      <section class="sec"><div class="fc-done"><span class="big" style="color:var(--good)">Done</span><span class="note">Reviewed ${plural(F.reviewed, 'card')} this session. ${due ? `${due} still due with these filters.` : 'Nothing left due.'}</span></div></section>
      <div class="acts">${due ? `<button class="btn pri grow" data-act="fcrestart">Keep going (${due} due)</button>` : ''}<button class="btn grow" data-act="fccram">Review all ${all}</button><button class="btn" data-act="subject" data-id="${esc(F.subject)}">Back</button></div>
      ${progress(F.subject)}</div>`;
  }
  const id = F.queue[F.pos], c = S.cards[id], s = S.cardstate[id] || {};
  if (!c) return `<div class="stack">${top}${empty('Card not found.')}</div>`;
  /* front and back are HTML, checked when the card was saved, imported or restored. */
  return `<div class="stack">${top}
    <div class="fc-barwrap"><span class="fc-prog">${F.pos + 1} / ${F.queue.length}</span><div class="bar"><i style="width:${pct(F.pos, F.queue.length)}%"></i></div></div>
    <section class="fcard" data-act="fcflip"><div class="fctags"><span class="fctag topic">${esc(c.topic)}</span>${(c.years || []).map(y => `<span class="fctag">${esc(yearTag(y))}</span>`).join('')}${c.highYield ? `<span class="fctag hy">★ ${Number(c.examCount) || 0} exams</span>` : ''}</div><div class="fc-q">${c.front}</div>
    ${F.flipped ? `<div class="fc-a">${F.typed ? `<div class="fc-your"><span class="lab">Your answer</span>${esc(F.typed)}</div>` : ''}${c.back}${srcLink(c)}</div>` : ''}
    <div class="fc-meta">Seen ${Number(s.reviewCount) || 0}×${s.known ? ' · known' : ''}${s.due && s.reviewCount ? ' · last due ' + fmtD(s.due) : ''}${F.flipped ? ` · <button class="src" data-act="cardedit" data-id="${esc(id)}">Edit card</button>` : ''}</div></section>
    ${F.flipped
      ? `<div class="fc-grades">${['Again', 'Hard', 'Good', 'Easy'].map(l => `<button class="fcg ${l.toLowerCase()}" data-act="fcg" data-g="${l.toLowerCase()}">${l}</button>`).join('')}</div>`
      : `<div class="fc-type"><input id="fc-input" placeholder="Type your answer (optional), then reveal" value="${esc(F.typed)}"></div><div class="acts"><button class="btn pri grow" data-act="fcflip">Show answer</button></div>`}</div>`;
}
document.addEventListener('change', e => {
  const k = e.target.dataset.fc, F = V.fc;
  if (!k || !F) return;
  F[k] = k === 'hy' ? e.target.checked : e.target.value;
  build(F, F.cram);
});

function progress(id) {
  const c = cardStats(decksOf(id)), n = (v, l) => `<div><span class="big">${v}</span><span class="note">${l}</span></div>`;
  return c.decks ? `<section class="sec"><h2>Flashcard progress</h2><div class="fc-stats">${n(c.pct + '%', 'known')}${n(c.due, 'due now')}${n(`${c.seen}/${c.total}`, 'seen')}</div><div class="bar" style="margin-top:4px"><i style="width:${c.pct}%"></i></div></section>` : '';
}
/* All decks, for the Progress tab. */
export function deckList() {
  const rows = list('decks').sort((a, b) => byOrder(subj(a.subject), subj(b.subject))).map(d => {
    const c = cardStats([d]);
    return `<button class="row" data-act="fcards" data-deck="${esc(d.id)}">${chip(d.subject)}<span class="grow"><span class="t">${esc(d.name)}</span><span class="s">${c.pct}% known · ${c.due} due · ${plural(c.total, 'card')}</span></span></button>`;
  }).join('');
  return rows && `<section class="sec"><h2>Flashcards</h2>${rows}</section>`;
}
function tile(id) {
  const decks = decksOf(id), d = decks[0], c = cardStats(decks);
  if (!d) return { label: 'Flashcards', act: 'addcards', text: 'none yet · write or import some' };
  return { label: 'Flashcards', act: decks.length > 1 || d.origin ? 'decks' : 'fcards', data: `data-deck="${esc(d.id)}"`, text: `${plural(c.total, 'card')}${decks.length > 1 ? ` in ${decks.length} decks` : ''} · ${c.due} due${c.total ? ` · ${c.pct}% known` : ''}` };
}
const session = cram => () => { if (V.fc) build(V.fc, cram) };
extend({
  views: { cards: { draw, after: drawTex } },
  tiles: [{ at: 10, draw: tile }],
  sections: [{ at: 60, draw: progress }],
  actions: {
    fcards: d => {
      const k = S.decks[d.deck];
      if (!k) return;
      closeSheet();
      const F = { deck: d.deck, subject: k.subject, topic: 'all', hy: false, reviewed: 0, queue: [], pos: 0 };
      goInto('cards', { fc: F });
      build(F);
    },
    fcflip: () => { const i = $('#fc-input'); if (i) V.fc.typed = i.value; V.fc.flipped = true; render() },
    fcg: d => grade(d.g), fcrestart: session(false), fccram: session(true)
  }
});
