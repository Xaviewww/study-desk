/* Study Desk: the AI services that can answer inside the app. The rest of the app only uses this shape,
   so a new service is one more entry in FACTORIES and nothing else changes:
   {id, name, company, note, pictures: most pictures per request (0 = none),
    ask(prompt, {images, signal, onText}) -> {text, truncated}}
   ask() rejects with ProviderError: message can be shown as it is, stop = don't try the other parts now. */

export class ProviderError extends Error {
  constructor(message, { stop = false, cancelled = false } = {}) { super(message); this.user = true; this.stop = stop; this.cancelled = cancelled }
}

/* ---------- Claude, through the account of the person using the page: no key ---------- */
const CLAUDE_ERRORS = {
  not_granted: ['Claude was not allowed for this app, so nothing was sent. Reload Study Desk to be asked again, or use another chatbot.', true],
  sampling_disabled: ['Claude is not available for this account. Use another chatbot instead.', true],
  session_expired: ['You are signed out of Claude. Reload Study Desk, sign in and continue: finished parts are kept.', true],
  rate_limited: ['Your Claude usage limit is reached, or too many requests were sent at once. Wait a little, then try again: finished parts are kept.', true],
  prompt_too_large: ['This part is too long for Claude. Use another file or split it.', false],
  images_unavailable: ['Claude can’t receive pictures here. Start again and choose “Text only”.', true],
  image_rejected: ['Claude could not read the pictures of these pages. Start again and choose “Text only”.', false],
  refused: ['Claude declined to answer for this part. Try another part of the course, or another chatbot.', false],
  empty_completion: ['Claude sent an empty answer. Try again with fewer cards.', false],
  upstream_error: ['The connection to Claude was lost. Check your connection and try again: finished parts are kept.', false]
};
const GONE = ['not_declared', 'capability_disabled', 'capability_removed'];
async function claudeAccount(runtime) {
  const sample = runtime && runtime.use ? await runtime.use('sample') : null;
  if (!sample) return null;
  const limits = await sample.limits().catch(() => null);
  return {
    id: 'claude', name: 'Claude', company: 'Anthropic', note: 'Nothing to copy. Uses your own Claude plan and its limits.',
    pictures: limits && limits.images ? limits.images.maxCount : 0,
    async ask(prompt, { images, signal, onText } = {}) {
      try {
        const o = { cache: false, signal, onText: u => onText && onText(u.text) };
        if (images && images.length) o.images = images;
        const r = await sample(prompt, o);
        return { text: r.text, truncated: !!r.truncated };
      } catch (e) {
        const code = (e && e.code) || 'upstream_error';
        if (code === 'cancelled') throw new ProviderError('Stopped.', { cancelled: true });
        const [m, stop] = CLAUDE_ERRORS[GONE.includes(code) ? 'sampling_disabled' : code] || CLAUDE_ERRORS.upstream_error;
        throw new ProviderError(m, { stop });
      }
    }
  };
}

const FACTORIES = [claudeAccount];
export async function available(runtime) {
  return (await Promise.all(FACTORIES.map(f => f(runtime).catch(() => null)))).filter(Boolean);
}
