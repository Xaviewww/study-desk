/* Study Desk: the AI services that can answer inside the app. The rest of the app only uses this shape,
   so a new service is one more entry in FACTORIES and nothing else changes:
   {id, name, company, note, pictures: most pictures per request (0 = none),
    agreed: false until the person accepted that their course is sent to it (missing = nothing to accept), agree(),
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

/* ---------- the services of the local server (server/ai.py): Claude Code, and later services with an API key ---------- */
const SERVER_ERRORS = {
  not_enabled: ['This AI service is switched off. Switch it on in ··· > AI services.', true],
  not_installed: ['This AI service can’t run on this computer. See ··· > AI services.', true],
  not_agreed: ['Nothing was sent: confirm first that your course may be sent to this service.', true],
  no_key: ['Add your API key in ··· > AI services first.', true],
  bad_key: ['The API key was refused. Check it in ··· > AI services: copy it again from the service’s website.', true],
  no_credit: ['Your account with this AI service has no credit left. Add some on its website, then try again: finished parts are kept.', true],
  bad_model: ['This model is not available with your key. Choose another one in ··· > AI services.', true],
  offline: ['The AI service can’t be reached. Check your internet connection and try again: finished parts are kept.', true],
  signed_out: ['Claude Code is not signed in on this computer. Open Claude Code, sign in, then try again: finished parts are kept.', true],
  rate_limited: ['The usage limit of this AI service is reached, or too many requests were sent at once. Wait a little, then try again: finished parts are kept.', true],
  prompt_too_large: ['This part is too long for this AI service. Use another file or split it.', false],
  images_unavailable: ['This AI service can’t receive pictures. Start again and choose “Text only”.', true],
  refused: ['The AI declined to answer for this part. Try another part of the course.', false],
  empty_completion: ['The AI sent an empty answer. Try again with fewer cards.', false],
  timeout: ['The AI took too long to answer. Try again with fewer cards.', false],
  unavailable: ['Study Desk is not running any more. Start it again, then try again: finished parts are kept.', true],
  upstream_error: ['The AI service did not answer. Check your connection and try again: finished parts are kept.', false]
};
async function onThisComputer(runtime) {
  const ai = runtime && runtime.use ? await runtime.use('ai') : null;
  if (!ai) return null;
  const { services } = await ai.list();
  return services.filter(s => s.ready).map(s => ({
    id: s.id, name: s.name, company: s.company, note: s.note, pictures: s.pictures,
    agreed: s.agreed,
    async agree() { await ai.change(s.id, { agreed: true }); this.agreed = true },
    async ask(prompt, { images, signal, onText } = {}) {
      try {
        return await ai.ask(s.id, prompt, { images, signal, onText });
      } catch (e) {
        const code = (e && e.code) || 'upstream_error';
        if (code === 'cancelled') throw new ProviderError('Stopped.', { cancelled: true });
        const [m, stop] = SERVER_ERRORS[code] || SERVER_ERRORS.upstream_error;
        throw new ProviderError(m, { stop });
      }
    }
  }));
}

/* Each factory gives one service, a list of them, or null. */
const FACTORIES = [onThisComputer, claudeAccount];
export async function available(runtime) {
  return (await Promise.all(FACTORIES.map(f => f(runtime).catch(() => null)))).flat().filter(Boolean);
}
