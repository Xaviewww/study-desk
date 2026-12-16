/* ··· > AI services: which AI services Study Desk may use to write cards and summaries (server/ai.py). */
/* imports (written by dev/check.mjs) */
import { esc } from './core.js';
import { runtime } from './db.js';
import { extend } from './extend.js';
import { closeSheet, field, sel, sheet, toast } from './ui.js';
const MODEL_NAMES = { '': 'Claude Code’s default', haiku: 'Haiku (fastest)', sonnet: 'Sonnet', opus: 'Opus (best)' };
function row(s) {
  const status = s.problem ? `<div class="warn-t">${esc(s.problem)}</div>` : s.ready ? '<div class="ok-t">Ready</div>' : '';
  return `<div class="sec"><span class="lab">${esc(s.name)} <span class="note">${esc(s.company)}</span></span><div class="note">${esc(s.note)}</div>
    <label class="tick"><input type="checkbox" name="on-${esc(s.id)}"${s.on ? ' checked' : ''}> Use ${esc(s.name)}</label>
    ${s.personal ? `<div class="note">Only for you, on your own computer, with your own plan. Anthropic does not allow sharing a Claude plan through an app: anyone else needs their own API key.</div>` : ''}
    ${s.models.length ? field('Model', sel('model-' + s.id, s.models.map(m => [m, MODEL_NAMES[m] || m]), s.model)) : ''}${status}</div>`;
}
async function aiSheet() {
  const ai = runtime && runtime.use ? await runtime.use('ai').catch(() => null) : null;
  if (!ai) return sheet('AI services', '<div class="note">Here Study Desk uses the AI of the app it runs in. Nothing to set.</div>');
  let list;
  try { list = (await ai.list()).services } catch (e) { return toast('The AI services can’t be read right now. Try again.') }
  sheet('AI services', `<div class="note">Study Desk sends your course to the service you choose when you create cards or a summary. You are asked before the first time.</div>${list.map(row).join('')}`, async f => {
    try {
      for (const s of list) {
        const v = { on: f['on-' + s.id] === 'on' };
        if (s.models.length) v.model = f['model-' + s.id] ?? s.model;
        await ai.change(s.id, v);
      }
    } catch (e) { return toast('This could not be saved. Try again.') }
    closeSheet();
    toast('Saved.');
  });
}
extend({ actions: { aisettings: aiSheet } });
