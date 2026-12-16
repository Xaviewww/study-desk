/* Tab "Month": load per day, exams, milestones and the plan of each period. */
/* imports (written by dev/check.mjs) */
import { DAY, MON, cst, d2n, esc, fmtD, list, n2d, numbers, r1, settings, subj, todayN, wd0, wkStart } from './core.js';
import { extend } from './extend.js';
import { RULES, hoursBetween } from './plan.js';
import { pct } from './ui.js';
function draw() {
  const t = todayN(), st = settings(), exams = list('exams'), dayCap = ((st.rules || {}).weeklyCapacityH || RULES.weeklyCapacityH) / 5;
  const end = d2n(st.calendarEnd || exams.map(e => e.date).filter(Boolean).sort().pop() || n2d(t + 120)), now = new Date(t * 864e5);
  let html = '';
  for (let i = 0; i < 14; i++) {
    const first = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1) / 864e5, at = new Date(first * 864e5), last = Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0) / 864e5;
    if (first > end) break;
    const cells = '<div class="day off"></div>'.repeat(wd0(first)) + numbers(first, last).map(n => {
      const d = n2d(n), h = hoursBetween(n, n + 1);
      return `<button class="day ${n === t ? 'today' : ''}" data-act="goweek" data-w="${wkStart(n)}"><div class="n"><span>${n - first + 1}</span>${h ? `<em>${r1(h)}</em>` : ''}</div>${exams.filter(e => e.date === d).map(e => `<span class="pill" style="${cst(e.subject)}">${esc(subj(e.subject).code)}</span>`).join('')}${list('milestones').filter(x => x.date === d).map(x => `<span class="msd">◆ ${esc(x.short || x.title)}</span>`).join('')}${h ? `<i class="heat" style="width:${pct(h, dayCap)}%;opacity:.7"></i>` : ''}</button>`;
    }).join('');
    const plans = list('periods').filter(p => d2n(p.start) <= last && d2n(p.end) >= first).sort((a, b) => a.start.localeCompare(b.start));
    html += `<section class="sec"><h2>${MON[at.getUTCMonth()]} ${at.getUTCFullYear()}</h2><div class="mo"><div class="moh">${DAY.map(x => `<span>${x[0]}</span>`).join('')}</div><div class="mog">${cells}</div></div>${plans.map(p => `<button class="note per" data-act="period" data-id="${esc(p.id)}"><b>${fmtD(p.start).slice(4)} – ${fmtD(p.end).slice(4)}:</b> ${esc(p.plan)}</button>`).join('')}</section>`;
  }
  return `<div class="sechead" style="margin-bottom:8px"><span class="note">Plans for a period appear under each month.</span><button class="ib" data-act="newperiod">+ Plan</button></div><div class="months">${html}</div>`;
}
extend({ views: { month: { label: 'Month', at: 30, draw } } });
