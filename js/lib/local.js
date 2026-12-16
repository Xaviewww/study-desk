/* Study Desk on its own computer: the services claude.ai gave the app (db, assets, downloads), and the AI services (ai), provided by
   server/app.py with the same contract (docs/plateforme.md). The rest of the app does not know the difference.
   local() resolves to {use(name)} when the server answers, or null. */
const client = Math.random().toString(36).slice(2);
const HEADERS = { 'X-Requested-With': 'StudyDesk', 'X-Client': client };
const fail = code => { const e = new Error(code); e.code = code; return e };
const copy = o => (o == null ? o : JSON.parse(JSON.stringify(o)));

async function call(method, url, body, type = 'application/json') {
  let r;
  try {
    r = await fetch(url, { method, headers: body === undefined ? HEADERS : { ...HEADERS, 'Content-Type': type }, body: body === undefined ? undefined : type === 'application/json' ? JSON.stringify(body) : body, credentials: 'same-origin', cache: 'no-store' });
  } catch (e) { throw fail('unavailable') }
  const x = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(x.code || (r.status === 413 ? 'too_large' : r.status >= 500 ? 'unavailable' : 'invalid_argument'));
  return x;
}
const q = (k, v) => `?${k}=${encodeURIComponent(v)}`;

/* ---------- db ---------- */
const listeners = new Map(); /* collection -> Set of {next, error} */
const cache = new Map(); /* collection -> Map id -> data, for collections someone listens to */
const parentOf = p => p.slice(0, p.lastIndexOf('/'));
const snapshot = c => ({ docs: [...(cache.get(c) || new Map())].map(([id, d]) => ({ id, data: () => copy(d) })), metadata: { fromCache: false } });
function tell(c) {
  const l = listeners.get(c);
  if (l && l.size) setTimeout(() => { for (const x of l) try { x.next(snapshot(c)) } catch (e) { console.error(e) } });
}
async function refetch(c) {
  try {
    const { docs } = await call('GET', '/api/collection' + q('c', c));
    cache.set(c, new Map(docs.map(d => [d.id, d.data])));
    tell(c);
  } catch (e) { for (const x of listeners.get(c) || []) x.error && x.error(e) }
}
/* What this window changed is known at once; what another window changed arrives from the server. */
function changed(path, data) {
  const c = parentOf(path), m = cache.get(c);
  if (!m) return;
  if (data === undefined) m.delete(path.slice(c.length + 1)); else m.set(path.slice(c.length + 1), copy(data));
  tell(c);
}
const doc = path => ({
  id: path.slice(path.lastIndexOf('/') + 1),
  async get() { const r = await call('GET', '/api/doc' + q('p', path)); return { id: this.id, exists: r.exists, data: () => copy(r.data ?? undefined) } },
  async set(v) { await call('PUT', '/api/doc' + q('p', path), v); changed(path, v) },
  async update(v) {
    await call('PATCH', '/api/doc' + q('p', path), v);
    const c = parentOf(path), m = cache.get(c), id = path.slice(c.length + 1);
    if (m && m.has(id)) changed(path, { ...m.get(id), ...v });
  },
  async delete() { await call('DELETE', '/api/doc' + q('p', path)); changed(path) }
});
const db = {
  doc,
  collection: c => ({
    doc: id => doc(c + '/' + id),
    onSnapshot(next, error) {
      const x = { next, error };
      if (!listeners.has(c)) listeners.set(c, new Set());
      listeners.get(c).add(x);
      if (cache.has(c)) tell(c); else refetch(c);
      return () => listeners.get(c).delete(x);
    }
  })
};
/* Changes made in another window or tab. The page reads nothing before this is open, so no change can slip between.
   After a lost connection, everything is read again. */
function follow() {
  if (!window.EventSource) return Promise.resolve();
  let lost = false;
  const es = new EventSource('/api/events');
  es.onmessage = e => { try { const m = JSON.parse(e.data); if (m.from !== client && listeners.has(m.c)) refetch(m.c) } catch (err) { } };
  return new Promise(ready => {
    setTimeout(ready, 3000);
    es.onerror = () => { lost = true };
    es.onopen = () => { ready(); if (lost) { lost = false; for (const c of listeners.keys()) refetch(c) } };
  });
}

/* ---------- assets: PDFs and pictures, read back at /_blob/{id} ---------- */
const assets = {
  async upload(blob, o = {}) { return { id: (await call('POST', '/api/assets', blob, o.type || blob.type || 'application/octet-stream')).id } },
  list: () => call('GET', '/api/assets'),
  async delete(id) { await call('DELETE', '/api/assets/' + encodeURIComponent(id)); return { deleted: true } }
};

/* ---------- downloads: an ordinary browser download ---------- */
const downloads = {
  async save({ filename, data }) {
    const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return { status: 'saved' };
  }
};

const base64 = blob => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] || '');
  r.onerror = () => no(fail('invalid_argument'));
  r.readAsDataURL(blob);
});
/* ---------- ai: the AI services the server can ask (server/ai.py) ---------- */
const ai = {
  list: () => call('GET', '/api/ai'),
  change: (id, values) => call('PATCH', '/api/ai/' + encodeURIComponent(id), values),
  models: id => call('GET', '/api/models' + q('s', id)),
  /* Resolves to {text, truncated}; rejects with {code} ('cancelled' when signal stops it). The answer arrives as lines of JSON. */
  async ask(id, prompt, { images, signal, onText } = {}) {
    let r;
    const pics = await Promise.all((images || []).map(base64));
    try {
      r = await fetch('/api/ask' + q('s', id), { method: 'POST', headers: { ...HEADERS, 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, images: pics }), credentials: 'same-origin', cache: 'no-store', signal });
    } catch (e) { throw fail(signal && signal.aborted ? 'cancelled' : 'unavailable') }
    if (!r.ok) { const x = await r.json().catch(() => ({})); throw fail(x.code || 'upstream_error') }
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        buf += dec.decode(value || new Uint8Array(), { stream: !done });
        let k;
        while ((k = buf.indexOf('\n')) >= 0) {
          const t = buf.slice(0, k).trim();
          buf = buf.slice(k + 1);
          if (!t) continue;
          const m = JSON.parse(t);
          if (m.error) throw fail(m.error);
          if (m.done) return { text: String(m.text), truncated: !!m.truncated };
          if (typeof m.text === 'string' && onText) onText(m.text);
        }
        if (done) throw fail('upstream_error');
      }
    } catch (e) {
      if (signal && signal.aborted) throw fail('cancelled');
      throw e && e.code ? e : fail('upstream_error');
    } finally { reader.cancel().catch(() => {}) }
  }
};

export async function local() {
  try { await call('GET', '/api/collection' + q('c', 'meta')) } catch (e) { return null }
  await follow();
  const services = { db, assets, downloads, ai };
  return { use: async name => services[name] || null };
}
