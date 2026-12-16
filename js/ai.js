/* ··· > AI services: which AI services Study Desk may use to write cards and summaries (server/ai.py). */
/* imports (written by dev/check.mjs) */
import { $, esc } from './core.js';
import { runtime } from './db.js';
import { extend } from './extend.js';
import { closeSheet, field, on, sel, sheet, toast } from './ui.js';
const MODEL_NAMES = { '': 'Claude Code’s default', haiku: 'Haiku (fastest)', sonnet: 'Sonnet', opus: 'Opus (best)' };
function row(s) {
  const status = s.problem ? `<div class="warn-t">${esc(s.problem)}</div>` : s.ready ? '<div class="ok-t">Ready</div>' : '';
  const key = s.usesKey
    ? `${field(`API key ${s.keyPage ? `<a class="note" href="${esc(s.keyPage)}" target="_blank" rel="noopener noreferrer">Get a key</a>` : ''}`, `<input id="f-key-${esc(s.id)}" name="key-${esc(s.id)}" type="password" autocomplete="off" spellcheck="false" placeholder="${s.hasKey ? 'Saved. Leave empty to keep it.' : 'Paste your key here'}">`)}
      ${s.hasKey ? `<label class="tick"><input type="checkbox" name="forget-${esc(s.id)}"> Remove the saved key</label>` : ''}
      <div class="note">Your key stays on this computer${navigator.platform.startsWith('Win') ? ', in the Windows Credential Manager' : ''}. It is never shown again and never put in a backup.</div>`
    : '';
  const model = !s.models.length
    ? ''
    : s.usesKey
      ? field('Model', `<input id="f-model-${esc(s.id)}" name="model-${esc(s.id)}" list="ml-${esc(s.id)}" value="${esc(s.model || s.models[0])}" spellcheck="false"><datalist id="ml-${esc(s.id)}">${s.models.map(m => `<option value="${esc(m)}">`).join('')}</datalist>`) + (s.hasKey ? `<div class="acts"><button class="btn" type="button" data-do="models" data-id="${esc(s.id)}">Show the models of my key</button></div>` : '')
      : field('Model', sel('model-' + s.id, s.models.map(m => [m, MODEL_NAMES[m] || m]), s.model));
  return `<div class="sec"><span class="lab">${esc(s.name)} · ${esc(s.company)}</span><div class="note">${esc(s.note)}</div>
    <label class="tick"><input type="checkbox" name="on-${esc(s.id)}"${s.on ? ' checked' : ''}> Use ${esc(s.name)}</label>
    ${s.personal ? `<div class="note">Only for you, on your own computer, with your own plan. Anthropic does not allow sharing a Claude plan through an app: anyone else needs their own API key.</div>` : ''}
    ${key}${model}${status}</div>`;
}
async function aiSheet() {
  const ai = runtime && runtime.use ? await runtime.use('ai').catch(() => null) : null;
  if (!ai) return sheet('AI services', '<div class="note">Here Study Desk uses the AI of the app it runs in. Nothing to set.</div>');
  let list;
  try { list = (await ai.list()).services } catch (e) { return toast('The AI services can’t be read right now. Try again.') }
  sheet('AI services', `<div class="note">Study Desk sends your course to the service you choose when you create cards or a summary. You are asked before the first time. With an API key, you pay the service directly for what you use.</div>${list.map(row).join('')}`, async f => {
    try {
      for (const s of list) {
        const v = { on: f['on-' + s.id] === 'on' };
        const m = (f['model-' + s.id] ?? '').trim();
        if (s.models.length && m) v.model = m;
        if (s.usesKey) {
          const k = (f['key-' + s.id] || '').trim();
          if (k) v.key = k;
          else if (f['forget-' + s.id] === 'on') v.key = '';
        }
        await ai.change(s.id, v);
      }
    } catch (e) { return toast('This could not be saved. Check the key and the model name, then try again.') }
    closeSheet();
    toast('Saved.');
  });
  on('models', async b => {
    const id = b.dataset.id;
    b.disabled = true;
    try {
      const { models } = await ai.models(id);
      $('#ml-' + id).innerHTML = models.map(m => `<option value="${esc(m)}">`).join('');
      b.textContent = `${models.length} models: click the model box to choose`;
    } catch (e) { b.textContent = 'The models could not be read. Check the key.'; b.disabled = false }
  });
}
extend({ actions: { aisettings: aiSheet } });
