/* Every kind of record Study Desk stores, in one table. A new line here is all a new kind of record needs:
   it is then read live (S.<name>), backed up, checked on restore, erased and deleted with its course.

   names   [one, many]: counted in the backup screen and before deleting a course
   course  true when each record has a `subject` (course id) and goes away with that course
   later   true when the app may start before these have arrived (large or rarely needed first)
   closed  true when changes pasted from a chat may not touch it
   valid   what a restored record needs at least; others are left out and counted */
export const isDay = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v));
export const isTime = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const isWeekday = v => Number.isInteger(v) && v >= 1 && v <= 7;
const span = d => isTime(d.start) && isTime(d.end);

export const SCHEMA = {
  meta: {},
  subjects: { names: ['course', 'courses'], valid: d => !!d.name },
  exams: { names: ['exam', 'exams'], course: true, valid: d => isDay(d.date) },
  classes: { names: ['class', 'classes'], course: true, valid: d => isWeekday(d.weekday) && span(d) },
  blocks: { names: ['study block', 'study blocks'], course: true, valid: d => isDay(d.date) && span(d) },
  topics: { names: ['topic', 'topics'], course: true },
  milestones: { valid: d => !d.date || isDay(d.date) },
  commitments: { valid: d => isWeekday(d.weekday) && span(d) },
  periods: { valid: d => isDay(d.start) && isDay(d.end) },
  log: { course: true },
  reviews: {},
  history: { closed: true, valid: d => typeof d.ts === 'string' },
  cards: { names: ['flashcard', 'flashcards'], course: true, later: true },
  cardstate: { later: true },
  summaries: { names: ['summary', 'summaries'], course: true, later: true },
  /* Decks and files come last: they are written after what they contain, so none is ever shown half saved. */
  decks: { course: true, later: true },
  materials: { names: ['file', 'files'], course: true, later: true, closed: true }
};
export const COLS = Object.keys(SCHEMA);
