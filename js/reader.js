/* The reader of course files: the pages of the PDF, or the text that was read from the file. */
/* imports (written by dev/check.mjs) */
import { $, S, esc, store, subj } from './core.js';
import { extend, run } from './extend.js';
import { loadUnits, openStored } from './library.js';
import { R, empty, openLayer } from './ui.js';
/* page: where to open (else where reading stopped). after: runs when the reader is closed. */
export function openReader(id, page, after) {
  const m = S.materials[id];
  if (!m) return;
  const r = openLayer({ id, m, after, jump: page || 0, zoom: 1, page: page || 1, mode: m.assetId ? 'pages' : 'text' }, m.name, `<button class="ib" id="rd-x">‹ ${esc(subj(m.subject).code)}</button><span class="ttl">${esc(m.name)}</span><span class="rd-tools" id="rd-tools"></span>${m.assetId && m.parts ? '<span class="seg" id="rd-mode"><button data-m="pages" class="on">Pages</button><button data-m="text">Text</button></span>' : ''}`);
  const tabs = $('#rd-mode');
  if (tabs) tabs.onclick = e => {
    const b = e.target.closest('button');
    if (!b || b.dataset.m === r.mode) return;
    r.mode = b.dataset.m;
    for (const x of tabs.children) x.classList.toggle('on', x === b);
    show(r);
  };
  $('#rd-body').focus();
  show(r);
}
function show(r) {
  if (r.io) r.io.disconnect();
  if (r.ro) r.ro.disconnect();
  r.io = r.ro = null;
  $('#rd-body').onscroll = null;
  $('#rd-tools').innerHTML = '';
  (r.mode === 'pages' ? showPages : showText)(r).catch(e => { if (R === r) $('#rd-body').innerHTML = empty(e && e.gone ? 'The original file can’t be found. Delete it and add it again.' : 'This file can’t be opened right now. Check your connection, close it and try again.') });
}
async function showText(r) {
  const body = $('#rd-body');
  if (!r.units) { body.innerHTML = '<div class="note">Loading the text…</div>'; r.units = await loadUnits(r.id, r.m) }
  if (R !== r || r.mode !== 'text') return;
  body.innerHTML = `<div class="rd-text">${r.units.map(u => `<section data-n="${esc(u.n)}"><span class="lab">${esc(u.label)}</span><p>${esc(u.text)}</p></section>`).join('') || empty('No text was found in this file.')}</div>`;
  const at = (r.m.assetId || r.jump) && r.page > 1 && $(`[data-n="${r.page}"]`, body);
  body.scrollTop = at ? at.offsetTop - body.offsetTop - 12 : 0;
}
/* Only the pages near the window are drawn; the others are empty boxes of the right size. */
async function showPages(r) {
  const body = $('#rd-body');
  if (!r.pdf) {
    body.innerHTML = '<div class="note">Opening the file…</div>';
    const pdf = await openStored(r.m);
    if (R !== r) return void pdf.destroy();
    r.pdf = pdf;
    r.page = Math.min(pdf.numPages, Math.max(1, r.jump || +store('sd-page-' + r.id) || 1));
    /* Page sizes first, so the scroll bar is right before the pages are drawn. */
    const v = (await pdf.getPage(1)).getViewport({ scale: 1 });
    r.size = Array.from({ length: pdf.numPages }, () => [v.width, v.height]);
  }
  if (R !== r || r.mode !== 'pages') return;
  const N = r.pdf.numPages, near = new Set(), top = p => p.offsetTop - body.offsetTop;
  $('#rd-tools').innerHTML = `<input id="rd-p" inputmode="numeric" aria-label="Page" value="${r.page}"><span class="note">/ ${N}</span><button class="ib" id="rd-out" aria-label="Zoom out">−</button><button class="ib" id="rd-in" aria-label="Zoom in">+</button>`;
  body.innerHTML = r.size.map((_, i) => `<div class="pg" data-p="${i + 1}" role="img" aria-label="Page ${i + 1}"></div>`).join('');
  const pages = [...body.children], fit = () => Math.min(1000, body.clientWidth - 24);
  const height = (p, i) => { p.style.height = (r.w * r.size[i][1]) / r.size[i][0] + 'px' };
  const layOut = () => { r.w = fit() * r.zoom; pages.forEach((p, i) => { p.style.width = r.w + 'px'; height(p, i) }) };
  const jump = n => { r.page = n; store('sd-page-' + r.id, n); body.scrollTop = top(pages[n - 1]) - 8 };
  const clear = p => {
    if (p.task) p.task.cancel();
    p.task = null;
    p.drawn = 0;
    const c = p.firstChild;
    if (c) { c.width = c.height = 0; c.remove() } /* frees the memory at once on iPhone */
  };
  const draw = async p => {
    const w = r.w, i = +p.dataset.p - 1;
    if (p.drawn === w) return;
    clear(p);
    p.drawn = w;
    try {
      const pg = await r.pdf.getPage(i + 1), b = pg.getViewport({ scale: 1 });
      if (Math.abs(b.width / b.height - r.size[i][0] / r.size[i][1]) > 0.001) {
        const above = top(p) < body.scrollTop, before = p.offsetHeight;
        r.size[i] = [b.width, b.height];
        height(p, i);
        if (above && i + 1 !== r.page) body.scrollTop += p.offsetHeight - before;
      }
      if (p.drawn !== w || !near.has(p) || R !== r) return;
      /* Canvas capped near 12 megapixels: phones refuse larger ones. */
      const viewport = pg.getViewport({ scale: Math.min((w / b.width) * Math.min(2, devicePixelRatio || 1), Math.sqrt(12e6 / (b.width * b.height))) }), c = document.createElement('canvas');
      c.width = Math.floor(viewport.width);
      c.height = Math.floor(viewport.height);
      p.replaceChildren(c);
      p.task = pg.render({ canvasContext: c.getContext('2d'), viewport });
      await p.task.promise;
      p.task = null;
    } catch (e) { if (e && e.name !== 'RenderingCancelledException' && R === r) p.drawn = 0 }
  };
  const resize = () => { if (R === r && r.mode === 'pages' && Math.abs(fit() * r.zoom - r.w) >= 1) { const n = r.page; layOut(); jump(n); near.forEach(draw) } };
  layOut();
  jump(r.page);
  r.io = new IntersectionObserver(es => { for (const { target: p, isIntersecting } of es) if (isIntersecting) { near.add(p); draw(p) } else { near.delete(p); clear(p) } }, { root: body, rootMargin: '700px 0px' });
  pages.forEach(p => r.io.observe(p));
  r.ro = new ResizeObserver(resize);
  r.ro.observe(body);
  let t;
  body.onscroll = () => {
    const y = body.scrollTop + body.clientHeight * 0.35, after = pages.findIndex(p => top(p) > y), n = after < 0 ? N : Math.max(1, after), box = $('#rd-p');
    if (n === r.page) return;
    r.page = n;
    if (document.activeElement !== box) box.value = n;
    clearTimeout(t);
    t = setTimeout(() => store('sd-page-' + r.id, n), 400);
  };
  $('#rd-p').onchange = e => { const n = Math.min(N, Math.max(1, parseInt(e.target.value, 10) || r.page)); e.target.value = n; jump(n) };
  const zoom = f => { r.zoom = Math.min(4, Math.max(0.5, r.zoom * f)); resize() };
  $('#rd-out').onclick = () => zoom(1 / 1.25);
  $('#rd-in').onclick = () => zoom(1.25);
}
extend({
  actions: {
    file: d => openReader(d.id),
    /* The source of a card or summary: closing the file goes back to the summary it was opened from. */
    src: d => { const r = R, y = r && $('#rd-body').scrollTop; openReader(d.id, +d.p, r && r.kind === 'summary' ? () => run('sumopen', { id: r.id, y }) : null) }
  }
});
