// مقابلة نسختين، وكشف النقل من كتبك. حساب مباشر على الجهاز: مفيش ذكاء اصطناعي ولا تخمين.
import { normalize } from './books.mjs';

const MAX_WORDS = 40_000;
// مفتاح الكلمة للمقارنة: من غير ترقيم، وبتوحيد الكتابة لو المالك عايز.
const bare = (w) => w.replace(/[^\p{L}\p{N}\p{M}]+/gu, '');
const words = (text) => String(text ?? '').split(/\s+/).filter((w) => bare(w));
const keyOf = (strict) => (w) => (strict ? bare(w).normalize('NFC') : normalize(bare(w)));

// فرق Myers: أقل عدد حذف وإضافة بين قايمتين.
function myers(a, b) {
  const n = a.length; const m = b.length; const max = n + m;
  const v = new Map([[1, 0]]); const trace = [];
  for (let d = 0; d <= max; d++) {
    if (d > 4000) throw new Error('النسختين مختلفتين جدًا. قابلهم على أجزاء أصغر.');
    trace.push(new Map(v));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v.get(k - 1) < v.get(k + 1)) ? v.get(k + 1) : v.get(k - 1) + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v.set(k, x);
      if (x >= n && y >= m) return backtrack(trace, n, m);
    }
  }
  return [];
}

function backtrack(trace, x, y) {
  const ops = [];
  for (let d = trace.length - 1; d >= 0; d--) {
    const v = trace[d]; const k = x - y;
    const prevK = k === -d || (k !== d && v.get(k - 1) < v.get(k + 1)) ? k + 1 : k - 1;
    const prevX = d ? v.get(prevK) : 0; const prevY = d ? prevX - prevK : 0;
    while (x > prevX && y > prevY) { x--; y--; ops.push(['same', x, y]); }
    if (d) ops.push(x === prevX ? ['add', x, --y] : ['del', --x, y]);
  }
  return ops.reverse();
}

export function collate(first, second, { strict = false } = {}) {
  const a = words(first); const b = words(second);
  if (!a.length || !b.length) throw new Error('الصق النسختين الأول.');
  if (a.length > MAX_WORDS || b.length > MAX_WORDS) throw new Error(`كل نسخة لحد ${MAX_WORDS} كلمة.`);
  const parts = []; const differences = [];
  let open = null;
  for (const [op, i, j] of myers(a.map(keyOf(strict)), b.map(keyOf(strict)))) {
    if (op === 'same') {
      open = null;
      const last = parts.at(-1);
      if (last?.same !== undefined) last.same.push(a[i]); else parts.push({ same: [a[i]] });
    } else {
      if (!open) {
        open = { first: [], second: [], before: a.slice(Math.max(0, i - 4), i).join(' ') };
        parts.push(open); differences.push(open);
      }
      if (op === 'del') open.first.push(a[i]); else open.second.push(b[j]);
    }
  }
  const flat = (p) => (p.same ? { same: p.same.join(' ') } : { first: p.first.join(' '), second: p.second.join(' '), before: p.before });
  return { words: [a.length, b.length], parts: parts.map(flat), differences: differences.map(flat) };
}

export function collationReport({ differences, words: [a, b] }) {
  const line = (d, n) => `${n + 1}. بعد «${d.before || 'أول النص'}»: ${!d.second ? `زادت الأولى «${d.first}»` : !d.first ? `زادت الثانية «${d.second}»` : `في الأولى «${d.first}»، وفي الثانية «${d.second}»`}.`;
  return `عدد الكلمات: الأولى ${a}، الثانية ${b}. عدد مواضع الفروق: ${differences.length}.\n\n${differences.map(line).join('\n')}`;
}

// أي 5 كلمات متتالية من النص موجودة في كتبك تتحسب نقل، وبنمدّها لأطول ما يطابق.
export function findCopied(text, pages, size = 5) {
  const original = words(text);
  if (original.length < size) throw new Error(`النص لازم ${size} كلمات على الأقل.`);
  if (original.length > MAX_WORDS) throw new Error(`لحد ${MAX_WORDS} كلمة.`);
  const keys = original.map(keyOf(false));
  const books = pages.map((p) => ({ ...p, keys: words(p.text).map(keyOf(false)) }));
  const index = new Map();
  books.forEach((p, n) => {
    for (let i = 0; i + size <= p.keys.length; i++) {
      const gram = p.keys.slice(i, i + size).join(' ');
      const list = index.get(gram) ?? [];
      if (list.length < 20) { list.push([n, i]); index.set(gram, list); }
    }
  });
  const matches = [];
  for (let i = 0; i + size <= keys.length;) {
    let best = null;
    for (const [n, j] of index.get(keys.slice(i, i + size).join(' ')) ?? []) {
      let length = size;
      while (i + length < keys.length && j + length < books[n].keys.length && keys[i + length] === books[n].keys[j + length]) length++;
      if (!best || length > best.length) best = { length, page: books[n] };
    }
    if (!best) { i++; continue; }
    matches.push({ text: original.slice(i, i + best.length).join(' '), words: best.length, title: best.page.title, page: best.page.printed });
    i += best.length;
  }
  const copied = matches.reduce((sum, m) => sum + m.words, 0);
  return { total: original.length, copied, percent: Math.round((copied / original.length) * 100), matches };
}
