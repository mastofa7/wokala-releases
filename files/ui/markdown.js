// عرض منسق لرد الوكيل (عناوين وقوايم وجداول وكود) بعناصر DOM بس: مفيش innerHTML ولا روابط ولا صور.
import { h } from './dom.js';

const inline = (s) => String(s).split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map((part) => {
  if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return h('strong', {}, part.slice(2, -2));
  if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return h('code', {}, part.slice(1, -1));
  return part;
});

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const BLOCK = /^(#{1,6}\s|```|\s*[-*•]\s|\s*\d+[.)]\s|>|\s*\|)/;

export function markdown(source) {
  const lines = String(source ?? '').split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.startsWith('```')) {
      const code = [];
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) code.push(lines[i]);
      i++; out.push(h('pre', { dir: 'ltr' }, code.join('\n'))); continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*)/);
    if (heading) { out.push(h(heading[1].length <= 2 ? 'h3' : 'h4', { dir: 'auto' }, inline(heading[2]))); i++; continue; }
    if (/^\s*\|/.test(line) && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1] ?? '')) {
      const head = cells(line); const rows = [];
      for (i += 2; i < lines.length && /^\s*\|/.test(lines[i]); i++) rows.push(cells(lines[i]));
      out.push(h('table', {}, h('tr', {}, head.map((c) => h('th', { dir: 'auto' }, inline(c)))), rows.map((r) => h('tr', {}, r.map((c) => h('td', { dir: 'auto' }, inline(c)))))));
      continue;
    }
    const list = line.match(/^\s*([-*•]|\d+[.)])\s+/);
    if (list) {
      const ordered = /\d/.test(list[1]); const marker = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*•]\s+/; const items = [];
      for (; i < lines.length && marker.test(lines[i]); i++) items.push(h('li', { dir: 'auto' }, inline(lines[i].replace(marker, ''))));
      out.push(h(ordered ? 'ol' : 'ul', ordered ? { start: parseInt(list[1], 10) } : {}, items)); continue;
    }
    if (line.startsWith('>')) {
      const quote = [];
      for (; i < lines.length && lines[i].startsWith('>'); i++) quote.push(lines[i].replace(/^>\s?/, ''));
      out.push(h('blockquote', { dir: 'auto' }, inline(quote.join('\n')))); continue;
    }
    const para = [line];
    for (i++; i < lines.length && lines[i].trim() && !BLOCK.test(lines[i]); i++) para.push(lines[i]);
    out.push(h('p', { dir: 'auto' }, inline(para.join('\n'))));
  }
  return h('div', { class: 'md' }, out);
}
