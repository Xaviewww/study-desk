/* Text typed by the person or an AI, to and from the HTML of a card. */
/* The text tools of lib/generate.js, loaded the first time they are needed. */
export let GL = null;
export const needGL = async () => (GL = GL || (await import('./lib/generate.js')));
export const missingPic = '<i>[picture not available]</i>';

/* $x$ is how many students write a formula; amounts such as "$5 and $6" are left alone. */
export const dollars = t => t.replace(/\$\$([^$]+)\$\$/g, (_, x) => `\n\`\`\`latex\n${x.trim()}\n\`\`\`\n`).replace(/\$([^\s$](?:[^$\n]*[^\s$])?)\$(?!\d)/g, '\\($1\\)');
/* A card back to editable text. What can't be typed (a picture, a table) stays as a numbered mark and is put back on saving. */
export function cardText(html) {
  const keep = [], hold = h => `[[${keep.push(h)}]]`;
  const walk = n => [...n.childNodes].map(c => {
    if (c.nodeType === 3) return c.data;
    if (c.nodeType !== 1) return '';
    const t = c.localName, k = c.classList, only = c.textContent.trim() && !c.children.length;
    if (k.contains('tex')) return `\n\`\`\`latex\n${c.textContent}\n\`\`\`\n`;
    if (k.contains('texi')) return `\\(${c.textContent}\\)`;
    if (k.contains('f')) return `\`${c.textContent}\``;
    if (t === 'br') return '\n';
    if (t === 'b' && only) return `**${c.textContent}**`;
    if (t === 'i' && only) return `*${c.textContent}*`;
    if (t === 'ul' || t === 'ol') return '\n' + [...c.children].map((l, i) => `${t === 'ul' ? '-' : i + 1 + '.'} ${walk(l).trim()}`).join('\n') + '\n';
    if (t === 'p') return walk(c) + '\n\n';
    if (['img', 'table', 'sub', 'sup', 'u'].includes(t)) return hold(c.outerHTML);
    return walk(c);
  }).join('');
  return { text: walk(new DOMParser().parseFromString(String(html), 'text/html').body).replace(/\n{3,}/g, '\n\n').trim(), keep };
}
/* Text to the HTML of a card; a single paragraph loses its <p>. Needs needGL() first. */
export const fromText = (t, keep = []) => GL.toHtml(dollars(t)).replace(/^<p>((?:(?!<\/?p>)[\s\S])*)<\/p>$/, '$1').replace(/\[\[(\d+)\]\]/g, (m, n) => keep[n - 1] || m);
