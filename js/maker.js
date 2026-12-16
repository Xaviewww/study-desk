/* "Create from a file": options, then either an AI service answers here or the person copies a prompt and pastes the reply, then a check of every item, then saving.
   What is said to the AI and how its reply is checked is in lib/generate.js; the services are in lib/providers.js. */
/* imports (written by dev/check.mjs) */
import { askError, askService } from './ask.js';
import { decksOf } from './cards.js';
import { $, S, esc, list, numbers, plain, plural, store, subj } from './core.js';
import { enqueue, errText, runtime } from './db.js';
import { extend, run } from './extend.js';
import { filesOf, loadUnits } from './library.js';
import { render } from './nav.js';
import { openReader } from './reader.js';
import { saveSet } from './save.js';
import { GL, needGL } from './text.js';
import { R, ask, closeReader, closeSheet, drawTex, empty, field, inp, openLayer, sel, sheet, toast } from './ui.js';
/* G, the draft: {subject, material, step: setup|prompts|run|preview, cards, sum, n, level, language, via: service id or "copy", send: text|attach, short, results: [reply per part], items: {cards, sections}}.
   It is kept in this browser, so closing the screen loses nothing. */
let G = null,
  PROV = [];
const prov = () => PROV.find(p => p.id === G.via) || null;
const LANGS = ['English', 'French', 'German', 'Spanish', 'Italian'];
const draftSave = () => {
  if (G) store('sd-make', JSON.stringify(G));
};
const draftClear = () => {
  G = null;
  store('sd-make', '');
};
function draftLoad(subject) {
  if (G && G.subject === subject && G.step !== 'setup' && S.materials[G.material]) return G;
  try {
    const d = JSON.parse(store('sd-make') || 'null');
    return d && d.v === 1 && d.subject === subject && S.materials[d.material] && d.step !== 'setup' ? d : null;
  } catch (e) {
    return null;
  }
}
/* Pages can be shown as pictures when the original PDF is stored and the service takes pictures. */
const canShow = m => !!m.assetId && !!prov() && prov().pictures > 0;
const canAttach = m => m.unit === 'page' || m.unit === 'slide';
async function openMaker(subject, material) {
  const files = filesOf(subject);
  if (!files.length) {
    toast('Add a course file first.');
    return run('addfiles', { id: subject });
  }
  closeSheet();
  const draft = draftLoad(subject);
  if (draft && (!material || material === draft.material)) G = draft;
  else G = { v: 1, subject, material: material || files[0].id, step: 'setup', cards: true, sum: false, n: 20, level: 'normal', language: '', via: null, send: null, short: false, results: [] };
  const r = openLayer(
    { kind: 'make', units: {}, closed: () => { if (G && G.step !== 'setup') toast('Your draft is kept. Open “Create” to continue.') } },
    'Create flashcards or a summary',
    `<button class="ib" id="rd-x">‹ ${esc(subj(subject).code)}</button><span class="ttl" id="mk-t"></span><span class="rd-tools" id="mk-bar"></span>`,
    '<div class="note">Loading…</div>'
  );
  const b = $('#rd-body');
  b.addEventListener('click', mkClick);
  b.addEventListener('change', mkChange);
  b.addEventListener('input', mkInput);
  b.addEventListener('paste', mkPaste);
  $('#mk-bar').addEventListener('click', mkClick);
  try {
    [, PROV] = await Promise.all([needGL(), import('./lib/providers.js').then(P => P.available(runtime))]);
  } catch (e) {
    if (R === r) b.innerHTML = empty('This screen can’t be opened right now. Check your connection and try again.');
    return;
  }
  if (R !== r) return;
  if (G.via == null) G.via = PROV.length && !['prompts', 'preview'].includes(G.step) ? PROV[0].id : 'copy';
  if (G.step === 'run' && !prov()) {
    G.via = 'copy';
    if (!G.results.some(Boolean)) G.step = 'setup';
  }
  mkShow();
}
/* Text of the chosen file, loaded once; a scan has none. */
async function mkUnits() {
  const r = R,
    id = G.material,
    m = S.materials[id];
  if (!r.units[id]) r.units[id] = await loadUnits(id, m);
  return r.units[id];
}
async function mkShow(top = true) {
  const r = R,
    b = $('#rd-body');
  if (!r || r.kind !== 'make' || !G) return;
  const m = S.materials[G.material],
    y = b.scrollTop;
  if (!m) {
    draftClear();
    closeReader();
    return toast('This file was deleted.');
  }
  let units;
  try {
    units = await mkUnits();
  } catch (e) {
    if (R === r)
      b.innerHTML = empty('The text of this file can’t be loaded. Check your connection, close this screen and try again.');
    return;
  }
  if (R !== r) return;
  r.doc = GL.indexDoc(units, m.unit, m.unitCount);
  r.scr = GL.looksScrambled(units);
  if (G.via !== 'copy' && !canShow(m)) G.send = units.length ? 'text' : null;
  else if (!canAttach(m)) G.send = 'text';
  else if (!units.length) G.send = 'attach';
  else if (!G.send) G.send = r.scr ? 'attach' : 'text';
  $('#mk-t').textContent = {
    setup: 'Create from your course',
    prompts: 'Copy, ask, paste back',
    run: `Create with ${prov() ? prov().name : 'AI'}`,
    preview: 'Check before saving'
  }[G.step];
  $('#mk-bar').innerHTML =
    G.step === 'setup'
      ? ''
      : `<button class="ib" data-mk="restart">Start again</button>${G.step === 'preview' ? '<button class="ib mk-pri" data-mk="save"></button>' : ''}`;
  b.innerHTML = `<div class="mk">${G.step === 'setup' ? mkSetup(m, units) : G.step === 'prompts' ? mkPrompts(m, units) : G.step === 'run' ? mkRunView(m, units) : mkPreview(m)}</div>`;
  if (G.step === 'preview') {
    mkCount();
    drawTex(b);
  }
  b.scrollTop = top ? 0 : y;
}
function mkSetup(m, units) {
  const P = prov(),
    attach = P ? canShow(m) : canAttach(m),
    opt = (k, t, s, dis) =>
      `<label class="pick${G.send === k ? ' on' : ''}${dis ? ' off' : ''}"><input type="radio" name="mk-send" value="${k}"${G.send === k ? ' checked' : ''}${dis ? ' disabled' : ''}><span><b>${t}</b><span class="note">${s}</span></span></label>`;
  return `${field(
    'Course file',
    sel(
      'mkfile',
      filesOf(G.subject).map(f => [f.id, `${f.name} (${plural(f.unitCount, f.unit)})`]),
      G.material
    )
  )}
    <fieldset class="mk-set"><legend class="lab">What to make</legend>
      <label class="tick"><input type="checkbox" id="mk-cards"${G.cards ? ' checked' : ''}> Flashcards</label>
      <label class="tick"><input type="checkbox" id="mk-sum"${G.sum ? ' checked' : ''}> Summary</label></fieldset>
    <div class="three">${field(
      'Level of detail',
      sel(
        'mklevel',
        [
          ['short', 'Short'],
          ['normal', 'Normal'],
          ['detailed', 'Detailed']
        ],
        G.level
      )
    )}${field('Cards', inp('mkn', G.n, 'number', `min="1" max="${GL.LIMITS.cards}"${G.cards ? '' : ' disabled'}`))}${field('Language', sel('mklang', [['', 'Same as course'], ...LANGS.map(l => [l, l])], G.language))}</div>
    <fieldset class="mk-set"><legend class="lab">Made by</legend>
      ${PROV.map(p => `<label class="pick${G.via === p.id ? ' on' : ''}"><input type="radio" name="mk-via" value="${esc(p.id)}"${G.via === p.id ? ' checked' : ''}><span><b>${esc(p.name)}, here in the app</b><span class="note">${esc(p.note)}</span></span></label>`).join('')}
      <label class="pick${P ? '' : ' on'}"><input type="radio" name="mk-via" value="copy"${P ? '' : ' checked'}><span><b>Another chatbot</b><span class="note">You copy a prompt, then paste the reply. Works with ChatGPT, Mistral and others.</span></span></label></fieldset>
    <fieldset class="mk-set"><legend class="lab">How your course is sent</legend>
      ${
        P
          ? `${opt('attach', 'Pages and text', attach ? `Best for formulas, diagrams and scans. ${esc(P.name)} sees each page. Uses more of your limits.` : m.format === 'pdf' ? 'Not available here: pictures can’t be sent.' : 'Only for PDF files: the pages of this file are not stored.', !attach)}
      ${opt('text', 'Text only', units.length ? 'Enough for courses that are mostly sentences.' : 'Not available: this file is a scan without text.', !units.length)}`
          : `
      ${opt('attach', 'Attach the file yourself', attach ? `Best for formulas and diagrams. You add the ${m.format === 'pdf' ? 'PDF' : 'file'} to your message in the chatbot.` : 'Not available for this file: it has no page numbers to check.', !attach)}
      ${opt('text', 'Put the text in the prompt', units.length ? 'Works in any chatbot. Only text is sent, without pictures.' : 'Not available: this file is a scan without text.', !units.length)}`
      }
      ${R.scr && units.length ? `<div class="alert warn"><span class="k">Formulas</span><span>The formulas of this file are scrambled when read as text. ${P ? (attach ? 'Send the pages too, to get correct ones.' : 'Check the formulas of the result.') : 'Attach the file instead to get correct ones.'}</span></div>` : ''}</fieldset>
    <div class="alert info"><span class="k">Privacy</span><span>${P ? `When you press the button below, “${esc(m.name)}” is sent to <b>${esc(P.name)} (${esc(P.company)})</b> through your own account. No other service receives it.` : 'Study Desk sends nothing by itself. The service you paste the prompt into receives your course text or file, under its own rules.'} Check that you are allowed to share this document.</span></div>
    <button class="btn pri" data-mk="go"${G.send ? '' : ' disabled'}>${P ? `Send to ${esc(P.name)} and create` : 'Make the prompt'}</button>`;
}
/* Parts are worked out again from the options, so a draft stays small. */
function mkParts(m, units) {
  let parts;
  if (G.send === 'attach') {
    const N = m.unitCount,
      size = prov() ? Math.max(1, Math.min(prov().pictures, GL.LIMITS.picturesPerPart)) : 40;
    parts = [];
    for (let a = 1; a <= N; a += size) parts.push({ a, b: Math.min(N, a + size - 1) });
    if (!prov() && parts.length > 1 && parts.at(-1).b - parts.at(-1).a < 8) {
      const l = parts.pop();
      parts.at(-1).b = l.b;
    }
    parts = parts.map(p => ({ ...p, units: units.length ? units.filter(u => u.n >= p.a && u.n <= p.b) : [] }));
  } else parts = GL.split(units, G.short ? GL.LIMITS.shortPartChars : GL.LIMITS.partChars).map(u => ({ a: u[0].n, b: u.at(-1).n, units: u }));
  const n = GL.shareCards(
    parts.map(p => (p.units.length ? p.units : [{ text: 'x'.repeat((p.b - p.a + 1) * 500) }])),
    G.n
  );
  return parts.map((p, i) => ({ ...p, cards: n[i] }));
}
function mkPromptText(i, want = G) {
  const m = S.materials[G.material],
    units = R.units[G.material],
    P = mkParts(m, units),
    p = P[i];
  return GL.buildPrompt({
    name: m.name,
    unit: m.unit,
    attach: !prov() && G.send === 'attach',
    pictures: prov() && G.send === 'attach' ? numbers(p.a, p.b) : null,
    units: p.units,
    range: G.send === 'attach' && P.length > 1 ? `${p.a}-${p.b}` : '',
    cards: want.cards ? p.cards : 0,
    summary: want.sum,
    level: G.level,
    language: G.language,
    part: i + 1,
    parts: P.length,
    avoid: list('cards')
      .filter(c => c.material === G.material)
      .map(c => plain(c.front))
  });
}
const CHATS =
  '<a href="https://chatgpt.com/" target="_blank" rel="noopener">ChatGPT</a>, <a href="https://claude.ai/new" target="_blank" rel="noopener">Claude</a>, <a href="https://chat.mistral.ai/" target="_blank" rel="noopener">Mistral</a> or another chatbot';
const pasteBox = (i, label) =>
  `<label class="f"><span class="lab">${label}</span><textarea class="mk-in" data-i="${i}" placeholder="Paste the chatbot’s whole reply" spellcheck="false"></textarea></label><div class="mk-msg bad-t" data-i="${i}" role="alert"></div>`;
function mkPrompts(m, units) {
  const P = mkParts(m, units),
    done = P.filter((_, i) => G.results[i]).length;
  return `<ol class="mk-steps"><li>Copy the prompt.</li><li>Open ${CHATS}${G.send === 'attach' ? `, <b>attach “${esc(m.name)}”</b> from your device,` : ','} paste the prompt and send it.</li><li>Copy the reply and paste it below. It is checked at once.</li></ol>
    ${P.length > 1 ? `<div class="note">This file is long, so it is split into ${P.length} prompts. Use a new message for each one. ${done} of ${P.length} done.</div>` : ''}
    ${P.map((p, i) => {
      const r = G.results[i];
      return `<section class="mk-part"><div class="sechead"><h2>${P.length > 1 ? `Part ${i + 1}: ` : 'Your course: '}${esc(GL.formatSource(m.unit, p.a === p.b ? [p.a] : Array.from({ length: p.b - p.a + 1 }, (_, k) => p.a + k)))}</h2>${r ? '<span class="ok-t">Done ✓</span>' : ''}</div>
      <div class="acts"><button class="btn ${r ? '' : 'pri'}" data-mk="copy" data-i="${i}">Copy prompt</button><button class="btn" data-mk="see" data-i="${i}">Show prompt</button></div>
      ${r ? `<div class="note">${[r.cards.length && plural(r.cards.length, 'card'), r.sections.length && plural(r.sections.length, 'summary section')].filter(Boolean).join(' and ')} received. <button class="lnk" data-mk="again" data-i="${i}">Paste another reply</button></div>` : pasteBox(i, 'Reply')}</section>`;
    }).join('')}
    ${G.send === 'text' && !done ? `<label class="tick"><input type="checkbox" id="mk-short"${G.short ? ' checked' : ''}> My chatbot says the prompt is too long: use shorter parts</label>` : ''}
    ${done ? `<button class="btn pri" data-mk="preview">${done < P.length ? `Continue with ${done} of ${P.length} parts` : 'See the result'}</button>` : ''}`;
}
/* Puts the parts together, leaves out repeats and points at cards that already exist. */
function mkMerge() {
  const rs = G.results.filter(Boolean),
    c = GL.mergeCards(rs.map(r => r.cards)),
    m = S.materials[G.material],
    old = list('cards')
      .filter(x => x.subject === G.subject && S.decks[x.deck])
      .map(x => ({ q: plain(x.front), d: S.decks[x.deck].name }));
  for (const x of c.cards) {
    const o = old.find(o => GL.sameQuestion(o.q, x.question));
    if (o) x.dup = o.d;
  }
  G.items = { cards: c.cards, sections: rs.flatMap(r => r.sections), dropped: c.dropped, skipped: rs.reduce((a, r) => a + r.skipped, 0) };
  G.title = (rs.find(r => r.title) || {}).title || m.name;
  G.deckName = m.name;
  G.target = 'new';
  G.only = false;
  G.step = 'preview';
}
const itemOf = k => G.items[k[0] === 'c' ? 'cards' : 'sections'][+k.slice(1)];
const live = k => G.items[k].filter(x => !x.del);
const flagsOf = x => [x.check, x.dup && `Similar card already in “${x.dup}”`].filter(Boolean);
function mkItem(k) {
  const x = itemOf(k),
    card = k[0] === 'c',
    fl = flagsOf(x),
    src = x.source ? `<button class="src" type="button" data-mk="src" data-k="${k}">${esc(x.source)} ▸</button>` : '';
  const body = x.edit
    ? `${field(card ? 'Question' : 'Heading', `<textarea data-k="${k}" data-p="${card ? 'question' : 'heading'}" rows="2">${esc(card ? x.question : x.heading)}</textarea>`)}${field(card ? 'Answer' : 'Text', `<textarea data-k="${k}" data-p="${card ? 'answer' : 'content'}" class="tall">${esc(card ? x.answer : x.content)}</textarea>`)}${card ? field('Topic', `<input data-k="${k}" data-p="topic" value="${esc(x.topic)}">`) : ''}<div class="note">Put formulas between \`backticks\` and **bold** words between stars. Start list lines with a dash.</div>`
    : `<div class="mk-q">${GL.lineHtml(card ? x.question : x.heading)}</div><div class="rich">${GL.toHtml(card ? x.answer : x.content)}</div>`;
  return `<article class="mk-item${x.del ? ' del' : ''}${x.redo ? ' redo' : ''}" data-item="${k}">${body}${fl.map(f => `<div class="warn-t">Check: ${esc(f)}.</div>`).join('')}
    <div class="mk-foot">${card && x.topic && !x.edit ? `<span class="fctag topic">${esc(x.topic)}</span>` : ''}${src}<span class="mk-tools">${x.del ? `<button class="ib" data-mk="del" data-k="${k}">Keep it</button>` : `<button class="ib" data-mk="edit" data-k="${k}">${x.edit ? 'Done' : 'Edit'}</button><button class="ib${x.redo ? ' mk-pri' : ''}" aria-pressed="${!!x.redo}" data-mk="redo" data-k="${k}">Redo</button><button class="ib" data-mk="del" data-k="${k}">Remove</button>`}</span></div></article>`;
}
function mkPreview(m) {
  const I = G.items,
    ck = [...live('cards'), ...live('sections')].filter(x => flagsOf(x).length).length,
    show = x => !G.only || flagsOf(x).length;
  const notes = [
    G.cards && I.cards.length + I.dropped < G.n && !I.redone && G.results.filter(Boolean).length === mkParts(m, R.units[G.material]).length
      ? `${I.cards.length} of the ${G.n} cards asked for were made.`
      : '',
    I.dropped ? `${plural(I.dropped, 'repeated card')} left out.` : '',
    I.skipped ? `${plural(I.skipped, 'incomplete item')} left out.` : '',
    !R.doc.index ? `This file is a scan, so the quotes could not be checked against it. Compare with the original.` : ''
  ].filter(Boolean);
  return `<div class="mk-save">${I.cards.length ? field('Save flashcards in', sel('mktarget', [['new', 'A new deck'], ...decksOf(G.subject).map(d => [d.id, d.name])], G.target)) + (G.target === 'new' ? field('Deck name', inp('mkdeck', G.deckName)) : '') : ''}${I.sections.length ? field('Summary title', inp('mktitle', G.title)) : ''}</div>
    ${notes.length ? `<div class="note">${notes.map(esc).join(' ')}</div>` : ''}
    ${ck ? `<label class="tick"><input type="checkbox" id="mk-only"${G.only ? ' checked' : ''}> Show only the ${ck} to check</label>` : ''}
    <div id="mk-redo"></div>
    ${I.cards.length ? `<section class="sec"><h2>Flashcards</h2>${I.cards.map((x, i) => (show(x) ? mkItem('c' + i) : '')).join('')}</section>` : ''}
    ${I.sections.length ? `<section class="sec"><h2>Summary</h2>${I.sections.map((x, i) => (show(x) ? mkItem('s' + i) : '')).join('')}</section>` : ''}`;
}
const redoKeys = () =>
  [...G.items.cards.map((x, i) => (x.redo && !x.del ? 'c' + i : 0)), ...G.items.sections.map((x, i) => (x.redo && !x.del ? 's' + i : 0))].filter(
    Boolean
  );
function mkCount() {
  const c = live('cards').length,
    s = live('sections').length,
    b = $('#mk-bar [data-mk="save"]');
  if (b) {
    b.textContent = c && s ? `Save ${plural(c, 'card')} + summary` : c ? `Save ${plural(c, 'card')}` : 'Save summary';
    b.disabled = !(c + s);
  }
  const ks = redoKeys(),
    box = $('#mk-redo');
  if (!box) return;
  const n = String(ks.length);
  if (box.dataset.n === n) return;
  box.dataset.n = n;
  box.innerHTML = ks.length
    ? `<section class="mk-part"><h2>Redo ${plural(ks.length, 'item')}</h2>${prov() ? `<div class="note">${esc(prov().name)} makes new versions of the marked items. The others stay as they are.</div><div class="acts"><button class="btn pri" data-mk="redorun">Redo with ${esc(prov().name)}</button><button class="btn" data-mk="tocopy">Use another chatbot</button></div><div class="mk-msg" data-i="redo" role="status"></div></section>` : `<div class="note">Copy this prompt${G.send === 'attach' ? ', send it in the same chat or attach the file again,' : ', send it to the chatbot'} and paste the reply here. The new versions replace the marked ones.</div><div class="acts"><button class="btn pri" data-mk="copy" data-i="redo">Copy prompt</button><button class="btn" data-mk="see" data-i="redo">Show prompt</button></div>${pasteBox('redo', 'Reply')}</section>`}`
    : '';
}
function mkRedoPrompt(want = { cards: true, sum: true }) {
  const m = S.materials[G.material],
    ks = redoKeys(),
    xs = ks.map(itemOf),
    units = R.units[G.material],
    near = new Set(xs.flatMap(x => x.pages.flatMap(p => [p - 1, p, p + 1]))),
    pics = prov() && G.send === 'attach' ? redoPages() : null;
  let u = units.filter(x => near.has(x.n));
  if (!u.length || xs.some(x => !x.pages.length)) u = GL.split(units)[0] || [];
  return GL.buildPrompt({
    name: m.name,
    unit: m.unit,
    attach: !prov() && G.send === 'attach',
    pictures: pics,
    units: pics ? units.filter(x => pics.includes(x.n)) : u,
    cards: want.cards ? ks.filter(k => k[0] === 'c').length : 0,
    summary: want.sum ? ks.filter(k => k[0] === 's').length : 0,
    level: G.level,
    language: G.language,
    redo: xs.map(x => `${x.question ? 'Flashcard' : 'Summary section'}: ${x.question || x.heading}${x.source ? ` (${x.source})` : ''}`),
    avoid: live('cards')
      .filter(x => !x.redo)
      .map(x => x.question)
  });
}
/* A checked reply, from a paste or from a service, goes in here. */
function redoPages() {
  const max = Math.min(prov().pictures, GL.LIMITS.picturesPerPart),
    N = S.materials[G.material].unitCount,
    cited = [...new Set(redoKeys().flatMap(k => itemOf(k).pages))];
  return (cited.length ? cited : numbers(1, N)).slice(0, max).sort((a, b) => a - b);
}
function mkTakeRedo(r) {
  const ks = redoKeys();
  let left = 0;
  for (const [p, pool, arr] of [
    ['c', r.cards, G.items.cards],
    ['s', r.sections, G.items.sections]
  ])
    for (const k of ks.filter(k => k[0] === p)) {
      const x = pool.shift();
      if (x) arr[+k.slice(1)] = x;
      else left++;
    }
  G.items.redone = true;
  draftSave();
  mkShow(false);
  toast(left ? `${plural(ks.length - left, 'item')} replaced. ${left} still marked.` : `${plural(ks.length, 'item')} replaced.`);
}
function mkTakePart(i, r) {
  G.results[i] = r;
  const P = mkParts(S.materials[G.material], R.units[G.material]);
  const all = P.every((_, k) => G.results[k]);
  if (all) mkMerge();
  draftSave();
  return all;
}
const redoWant = () => {
  const ks = redoKeys();
  return { cards: ks.some(k => k[0] === 'c'), summary: ks.some(k => k[0] === 's') };
};
function mkRead(i, text) {
  const msg = $(`.mk-msg[data-i="${i}"]`);
  try {
    if (i === 'redo') return mkTakeRedo(GL.readReply(text, redoWant(), R.doc));
    mkTakePart(i, GL.readReply(text, { cards: G.cards, summary: G.sum }, R.doc));
    mkShow(G.step === 'preview');
  } catch (e) {
    if (msg) msg.textContent = e && e.user ? e.message : 'This reply can’t be read. Nothing was saved. Copy it again from the chatbot.';
  }
}
function mkRunView(m, units) {
  const P = mkParts(m, units),
    run = R.run || [],
    done = P.filter((_, i) => G.results[i]).length,
    busy = !!R.ctl;
  return `<div class="note" id="mk-runnote">${busy ? 'Keep this screen open until it is finished.' : done ? `${done} of ${P.length} parts are done and kept.` : 'Nothing has been created yet.'}</div>
    ${P.map((p, i) => {
      const x = run[i] || {},
        ok = G.results[i];
      return `<section class="mk-part"><div class="sechead"><h2>${P.length > 1 ? `Part ${i + 1}: ` : 'Your course: '}${esc(GL.formatSource(m.unit, numbers(p.a, p.b)))}</h2>${ok ? '<span class="ok-t">Done ✓</span>' : ''}</div><div class="${x.bad ? 'bad-t' : 'note'}" data-run="${i}" role="status">${esc(ok ? [ok.cards.length && plural(ok.cards.length, 'card'), ok.sections.length && plural(ok.sections.length, 'summary section')].filter(Boolean).join(', ') : x.msg || (busy ? 'Waiting…' : 'Not started'))}</div></section>`;
    }).join('')}
    <div class="acts">${busy ? '<button class="btn" data-mk="stop">Stop</button>' : `<button class="btn ${done ? '' : 'pri'}" data-mk="run">${done || run.some(x => x && x.bad) ? `Try the missing part${P.length - done > 1 ? 's' : ''} again` : 'Continue'}</button>`}${!busy && done ? `<button class="btn pri" data-mk="preview">Continue with ${done} of ${P.length} parts</button>` : ''}${!busy && !done ? '<button class="btn" data-mk="tocopy">Use another chatbot</button>' : ''}</div>`;
}
/* The person is told before their course is sent to a service for the first time. */
function consent(go) {
  const P = prov();
  if (!P || P.agreed !== false) return go();
  ask(
    `Send your course to ${P.name}?`,
    `<p>To write cards and summaries, the content of your course file is sent to ${esc(P.name)} (${esc(P.company)}). ${esc(P.note)}</p><p class="note">You are asked once for each service.</p>`,
    'Send my course',
    () => P.agree().then(go, () => toast('This could not be saved. Try again.')),
    { danger: false }
  );
}
const asking = r => ({ service: prov(), layer: r, material: S.materials[G.material], signal: r.ctl.signal });
async function mkRun() {
  const r = R;
  if (r.ctl || !prov()) return;
  const ctl = (r.ctl = new AbortController()),
    m = S.materials[G.material],
    P = mkParts(m, r.units[G.material]),
    D = G,
    todo = P.map((_, i) => i).filter(i => !G.results[i]);
  r.run = [];
  mkShow(false);
  let stop = false;
  const one = async () => {
    while (todo.length && !stop && !ctl.signal.aborted) {
      const i = todo.shift(),
        x = (r.run[i] = { msg: '' }),
        say = t => {
          x.msg = t;
          const el = R === r && $(`[data-run="${i}"]`);
          if (el) el.textContent = t;
        };
      try {
        const res = await askService({ ...asking(r), build: w => mkPromptText(i, w), pages: D.send === 'attach' ? numbers(P[i].a, P[i].b) : null, want: { cards: D.cards, summary: D.sum }, say });
        if (R !== r || G !== D) return;
        mkTakePart(i, res);
        if (G.step === 'run') mkShow(false);
      } catch (e) {
        if (e && e.cancelled) x.msg = 'Stopped';
        else {
          x.bad = true;
          x.msg = askError(e);
          if (e && e.stop) stop = true;
        }
        if (R === r && G === D && G.step === 'run') mkShow(false);
      }
    }
  };
  /* The service answers about two requests at a time. */
  await Promise.all([one(), one()]);
  if (R !== r || G !== D) return;
  r.ctl = null;
  mkShow(G.step === 'preview');
}
async function mkRedoRun() {
  const r = R,
    D = G;
  if (r.ctl || !prov()) return;
  r.ctl = new AbortController();
  const ks = redoKeys().join(),
    b = $('[data-mk="redorun"]'),
    say = t => {
      const el = $('.mk-msg[data-i="redo"]');
      if (el) {
        el.className = 'mk-msg note';
        el.textContent = t;
      }
    };
  if (b) b.disabled = true;
  try {
    const res = await askService({ ...asking(r), build: mkRedoPrompt, pages: D.send === 'attach' ? redoPages() : null, want: redoWant(), say });
    if (R !== r || G !== D) return;
    r.ctl = null;
    if (redoKeys().join() !== ks) {
      say('The marked items changed in the meantime. Press the button again.');
      if (b) b.disabled = false;
      return;
    }
    mkTakeRedo(res);
  } catch (e) {
    if (R !== r || G !== D) return;
    r.ctl = null;
    const el = $('.mk-msg[data-i="redo"]');
    if (el) {
      el.className = 'mk-msg bad-t';
      el.textContent = e && e.cancelled ? 'Stopped.' : askError(e);
    }
    if (b) b.disabled = false;
  }
}
function mkClick(e) {
  const b = e.target.closest('[data-mk]');
  if (!b || b.tagName !== 'BUTTON') return;
  const a = b.dataset.mk,
    i = b.dataset.i,
    k = b.dataset.k,
    prompt = () => (i === 'redo' ? mkRedoPrompt() : mkPromptText(+i));
  if (a === 'go') {
    if (!G.cards && !G.sum) return toast('Choose flashcards, a summary or both.');
    G.n = Math.min(GL.LIMITS.cards, Math.max(1, Math.round(+$('#f-mkn').value) || 20));
    G.results = [];
    if (prov())
      consent(() => {
        G.step = 'run';
        draftSave();
        mkShow().then(() => mkRun());
      });
    else {
      G.step = 'prompts';
      draftSave();
      mkShow();
    }
  } else if (a === 'copy' || a === 'see') {
    const t = prompt(),
      show = () => {
        sheet(
          'Prompt',
          `<textarea class="mk-prompt" readonly aria-label="Prompt">${esc(t)}</textarea><div class="note">Select the text and copy it if the Copy button does not work.</div>`
        );
        const x = $('.mk-prompt');
        x.focus();
        x.select();
      };
    if (a === 'see') return show();
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(t))
      .then(() => {
        toast('Prompt copied.');
        b.textContent = 'Copied ✓';
        setTimeout(() => {
          if (b.isConnected) b.textContent = 'Copy prompt';
        }, 2500);
      }, show);
  } else if (a === 'run') consent(mkRun);
  else if (a === 'stop') {
    if (R.ctl) R.ctl.abort();
    b.disabled = true;
  } else if (a === 'redorun') consent(mkRedoRun);
  else if (a === 'tocopy') {
    if (R.ctl) return toast('Wait for the current request, or close this screen.');
    G.via = 'copy';
    if (G.step === 'run') {
      G.step = 'prompts';
      G.results = [];
    }
    const bx = $('#mk-redo');
    if (bx) delete bx.dataset.n;
    draftSave();
    mkShow(false);
  } else if (a === 'again') {
    G.results[+i] = null;
    draftSave();
    mkShow(false);
  } else if (a === 'preview') {
    mkMerge();
    draftSave();
    mkShow();
  } else if (a === 'restart') {
    if (G.step !== 'preview' && !G.results.some(Boolean)) {
      if (R.ctl) {
        R.ctl.abort();
        R.ctl = null;
      }
      G.step = 'setup';
      draftSave();
      return mkShow();
    }
    ask('Start again?', 'The replies and changes on this screen will be lost. Nothing saved in Study Desk is touched.', 'Start again', () => {
      if (R.ctl) { R.ctl.abort(); R.ctl = null }
      G = { ...G, step: 'setup', results: [] };
      delete G.items;
      store('sd-make', '');
      mkShow();
    });
  } else if (a === 'save') mkSave();
  else if (a === 'src') {
    const x = itemOf(k),
      y = $('#rd-body').scrollTop;
    openReader(G.material, x.pages[0], () => {
      openMaker(G.subject, G.material).then(() => {
        const q = $('#rd-body');
        if (q)
          setTimeout(() => {
            q.scrollTop = y;
          }, 60);
      });
    });
  } else if (k) {
    const x = itemOf(k);
    if (a === 'del') {
      x.del = !x.del;
      x.redo = x.edit = false;
    } else if (a === 'redo') x.redo = !x.redo;
    else if (a === 'edit') {
      if (x.edit) {
        const card = k[0] === 'c';
        if (!(card ? x.question : x.heading).trim() || !(card ? x.answer : x.content).trim())
          return toast(card ? 'A card needs a question and an answer.' : 'A section needs a heading and a text.');
      }
      x.edit = !x.edit;
    }
    draftSave();
    $(`[data-item="${k}"]`).outerHTML = mkItem(k);
    drawTex($(`[data-item="${k}"]`));
    mkCount();
    const f = $(`[data-item="${k}"] [data-mk="${a}"]`);
    f && f.focus({ preventScroll: true });
  }
}
function mkChange(e) {
  const t = e.target,
    v = t.value;
  if (t.id === 'f-mkfile') {
    G.material = v;
    G.send = null;
    return mkShow(false);
  }
  if (t.id === 'mk-cards') {
    G.cards = t.checked;
    $('#f-mkn').disabled = !t.checked;
  } else if (t.id === 'mk-sum') G.sum = t.checked;
  else if (t.id === 'f-mklevel') G.level = v;
  else if (t.id === 'f-mklang') G.language = v;
  else if (t.id === 'f-mkn') G.n = +v || G.n;
  else if (t.name === 'mk-via') {
    G.via = v;
    G.send = null;
    G.cards = $('#mk-cards').checked;
    G.sum = $('#mk-sum').checked;
    return mkShow(false);
  } else if (t.name === 'mk-send') {
    G.send = v;
    document.querySelectorAll('.pick').forEach(p => p.classList.toggle('on', p.contains(t)));
  } else if (t.id === 'mk-short') {
    G.short = t.checked;
    G.results = [];
    draftSave();
    mkShow(false);
  } else if (t.id === 'mk-only') {
    G.only = t.checked;
    mkShow(false);
  } else if (t.id === 'f-mktarget') {
    G.target = v;
    draftSave();
    mkShow(false);
  } else if (t.classList.contains('mk-in') && v.trim() && t.dataset.read !== v) mkRead(t.dataset.i === 'redo' ? 'redo' : +t.dataset.i, v);
}
function mkInput(e) {
  const t = e.target,
    d = t.dataset;
  if (d.k && d.p) {
    const x = itemOf(d.k);
    x[d.p] = t.value;
    clearTimeout(mkInput.t);
    mkInput.t = setTimeout(draftSave, 400);
  } else if (t.id === 'f-mkdeck') {
    G.deckName = t.value;
    draftSave();
  } else if (t.id === 'f-mktitle') {
    G.title = t.value;
    draftSave();
  }
}
function mkPaste(e) {
  const t = e.target;
  if (t.classList && t.classList.contains('mk-in'))
    setTimeout(() => {
      if (t.isConnected && t.value.trim()) {
        t.dataset.read = t.value;
        mkRead(t.dataset.i === 'redo' ? 'redo' : +t.dataset.i, t.value);
      }
    }, 0);
}
let mkBusy = false;
async function mkSave(sure) {
  if (mkBusy) return;
  const D = G, cards = live('cards'), sections = live('sections'), m = S.materials[D.material], marked = redoKeys().length;
  const filled = (...l) => l.every(t => t.trim());
  if (!cards.every(x => filled(x.question, x.answer)) || !sections.every(x => filled(x.heading, x.content))) return toast('One item is empty. Fill it in or remove it.');
  if (marked && !sure) return ask('Save without redoing?', `${plural(marked, 'item')} still marked “Redo” will be saved as they are now.`, 'Save anyway', () => mkSave(true), { danger: false });
  const say = t => { const b = $('#mk-bar [data-mk="save"]'); if (b) { b.disabled = true; b.textContent = t } };
  mkBusy = true;
  say('Saving…');
  try {
    await saveSet({
      subject: D.subject, base: { material: D.material, materialName: m.name, origin: 'generated' }, say: (i, n) => say(`Saving ${i} of ${n}…`),
      cards: cards.length && { target: D.target, name: (D.deckName || '').trim() || m.name, source: `Made from ${m.name}`, list: cards.map(x => ({ topic: x.topic || m.name, front: GL.lineHtml(x.question), back: GL.toHtml(x.answer), source: x.source, pages: x.pages })) },
      summary: sections.length && { title: (D.title || '').trim() || m.name, sections: sections.map(({ heading, content, source, pages }) => ({ heading, content, source, pages })) }
    });
  } catch (e) {
    mkBusy = false;
    render();
    if (R && R.kind === 'make') mkCount();
    return toast(errText(e, 'Nothing was saved. Check your connection and try again: your work is kept here.'));
  }
  mkBusy = false;
  draftClear();
  if (R && R.kind === 'make') closeReader();
  enqueue(() => { render(); toast(`Saved ${[cards.length && plural(cards.length, 'card'), sections.length && 'the summary'].filter(Boolean).join(' and ')}.`, true) });
}
extend({ actions: { make: d => openMaker(d.id, d.file) } });
