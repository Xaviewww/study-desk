/* Asks an AI service directly (see lib/providers.js) and reads its answer. Knows nothing about the screen. */
/* imports (written by dev/check.mjs) */
import { plural } from './core.js';
import { openStored } from './library.js';
import { GL } from './text.js';
import { R } from './ui.js';
/* Pictures of PDF pages. The opened PDF is kept in `layer`, which closes it with the screen. */
async function pagePictures(layer, m, pages, signal) {
  const out = [], stop = () => { if (signal.aborted || R !== layer) throw { cancelled: true } };
  if (!layer.pdf) {
    const pdf = await openStored(m).catch(() => { throw { user: true, stop: true, message: 'The original PDF can’t be opened. Try again, or start again and choose “Text only”.' } });
    if (layer.pdf || R !== layer) pdf.destroy(); else layer.pdf = pdf;
  }
  for (const n of pages) {
    stop();
    const pg = await layer.pdf.getPage(n), b = pg.getViewport({ scale: 1 }), viewport = pg.getViewport({ scale: Math.sqrt(1.2e6 / (b.width * b.height)) }), c = document.createElement('canvas');
    c.width = Math.floor(viewport.width);
    c.height = Math.floor(viewport.height);
    await pg.render({ canvasContext: c.getContext('2d'), viewport, background: '#fff' }).promise;
    out.push(await new Promise((ok, no) => c.toBlob(x => (x ? ok(x) : no(new Error('picture'))), 'image/jpeg', 0.88)));
    c.width = c.height = 0;
  }
  return out;
}
/* build({cards, sum}) writes the prompt; pages: numbers of the pages to send as pictures, or null; want: {cards, summary}; say(text) shows progress.
   If the answer is too long for one reply, cards and summary are asked for separately. */
export async function askService({ service: p, layer, material, build, pages, want, signal, say }) {
  say(pages ? 'Preparing the pages…' : 'Sending…');
  const images = pages ? await pagePictures(layer, material, pages, signal) : null;
  const go = async w => {
    if (signal.aborted) throw { cancelled: true };
    say(`${p.name} is reading your course. This can take a minute or two…`);
    const onText = t => {
      const count = k => (t.match(new RegExp(`"${k}"\\s*:`, 'g')) || []).length, n = count('question'), h = count('heading');
      say(`Writing: ${[n && plural(n, 'card'), h && plural(h, 'summary section')].filter(Boolean).join(', ') || 'starting'}…`);
    };
    const a = await p.ask(build({ cards: w.cards, sum: w.summary }), { images, signal, onText });
    if (a.truncated) return null;
    try { return GL.readReply(a.text, w, layer.doc) } catch (e) { throw e.user ? { user: true, message: `${p.name}’s answer could not be used, so nothing was kept from it. Try again.` } : e }
  };
  const all = await go(want);
  if (all) return all;
  const c = want.cards && want.summary && (await go({ cards: true, summary: false })), s = c && (await go({ cards: false, summary: true }));
  if (!s) throw { user: true, message: `${p.name}’s answer was too long and was cut. Start again with fewer cards or less detail.` };
  return { cards: c.cards, sections: s.sections, title: s.title, skipped: c.skipped + s.skipped };
}
export const askError = e => (e && e.user ? e.message : 'Something went wrong with this part. Check your connection and try again.');
