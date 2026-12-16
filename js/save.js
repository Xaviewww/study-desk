/* Saves a set of cards and a summary together: all of it, or nothing. One Undo removes it again. */
/* imports (written by dev/check.mjs) */
import { cardsOf, decksOf } from './cards.js';
import { S, clone, nextOrder, ofCourse, plural, subj, uid } from './core.js';
import { db, dbTry, enqueue, pool, record, removeDocs } from './db.js';
/* cards: {target: deck id or "new", name, list: [{front, back, topic, …}], source}; summary: {title, sections}
   base: fields every new record gets (origin, material …); pictures: ids of files uploaded for the cards; say(done, all).
   Returns the id of the deck. */
export async function saveSet({ subject, cards, summary, base, pictures = [], say = () => {} }) {
  const code = subj(subject).code, group = uid('g'), docs = [], lines = [];
  let deck, old, deckId;
  if (cards) {
    old = clone(S.decks[cards.target]) || null;
    deckId = old ? cards.target : `${subject}-${uid('g')}`;
    const have = cardsOf(deckId), n = cards.list.length, first = have.reduce((a, c) => Math.max(a, +(/-(\d+)$/.exec(c.id) || [])[1] + 1 || 0), 0), order = nextOrder(have);
    cards.list.forEach((x, i) => docs.push(['cards', `${deckId}-${String(first + i).padStart(3, '0')}`, { deck: deckId, subject, order: order + i, years: [], examCount: 0, highYield: false, ...base, ...x }]));
    deck = old ? { ...old, cardCount: have.length + n } : { name: cards.name, subject, order: nextOrder(decksOf(subject)), cardCount: n, source: cards.source, ...base };
    lines.push({ action: old ? 'update' : 'create', collection: 'decks', docId: deckId, summary: `Added ${plural(n, 'flashcard')} to “${deck.name}” (${code})`, before: old, after: deck, docs: docs.map(d => `cards/${d[1]}`), group, ...(pictures.length ? { assets: pictures } : {}) });
  }
  if (summary) {
    const id = uid('s');
    docs.push(['summaries', id, { subject, order: nextOrder(ofCourse('summaries', subject), 1), createdAt: new Date().toISOString(), ...base, ...summary }]);
    lines.push({ action: 'create', collection: 'summaries', docId: id, summary: `Added summary “${summary.title}” (${code})`, before: null, after: { title: summary.title }, group });
  }
  const sent = [];
  let n = 0;
  try {
    await pool(docs, async ([c, id, d]) => { sent.push(`${c}/${id}`); await dbTry(() => db.doc(`${c}/${id}`).set(d)); say(++n, docs.length) });
    /* The deck comes last: until it exists, none of its new cards are shown. */
    if (deck) await dbTry(() => db.doc('decks/' + deckId).set(deck));
  } catch (e) { await removeDocs(sent).catch(() => {}); throw e }
  for (const [c, id, d] of docs) S[c][id] = d;
  if (deck) S.decks[deckId] = deck;
  for (const l of lines) enqueue(() => record(l)).catch(() => {});
  return deckId;
}
