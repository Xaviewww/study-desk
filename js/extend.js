/* The places where Study Desk can grow. A feature is one file that calls extend({...}); add it to js/features.js.
   Nothing else has to change. Each entry can have `at` (a number) to choose its place; lower comes first.

   extend({
     views:    { name: { draw: () => html, label, at, after: box => {} } },   with a label it is also a tab
     actions:  { name: (data, element) => {} },            runs for a click on <button data-act="name" data-x="…">
     sections: [{ at, draw: courseId => html }],           blocks of the course page
     tiles:    [{ at, draw: courseId => ({ label, text, act, data }) }],      "Study" tiles of the course page
     add:      [{ at, label, act }],                       choices of the "+ Add" button; data.n is the chosen day
     more:     [{ at, label, act }],                       buttons at the top of the ··· menu
     rules:    [(ctx, warn) => warn({ lvl, key, text, week })],                warnings (see js/plan.js)
   })

   This file imports nothing, so any module can use it while it is loading. */
export const views = {};
export const actions = {};
export const places = { sections: [], tiles: [], add: [], more: [], rules: [] };
const order = (a, b) => (a.at || 0) - (b.at || 0);

export function extend({ views: v, actions: a, ...lists }) {
  Object.assign(views, v);
  Object.assign(actions, a);
  for (const [k, l] of Object.entries(lists)) {
    if (!places[k]) throw new Error(`extend(): unknown place "${k}"`);
    places[k].push(...l);
    places[k].sort(order);
  }
}
/* Views with a label, in order. */
export const tabs = () => Object.entries(views).filter(([, v]) => v.label).sort((a, b) => order(a[1], b[1])).map(([id, v]) => ({ id, ...v }));
export const isTab = id => !!(views[id] && views[id].label);
/* Does what a click on data-act="name" would do. The way for one feature to open another without importing it. */
export const run = (name, data = {}, element) => actions[name] && actions[name](data, element);
