// تعديل ملف Word موجود من غير ما يتعمل من جديد: التنسيق والحواشي والصور بتفضل مكانها.
import JSZip from 'jszip';

const PARTS = /^word\/(document|footnotes|endnotes|header\d*|footer\d*)\.xml$/;
const PARA = /<w:p[ >][\s\S]*?<\/w:p>/g;
const TEXT = /(<w:t(?: [^>]*)?>)([^<]*)(<\/w:t>)/g;
const dec = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const enc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const texts = (xml) => [...xml.matchAll(TEXT)].map((m) => dec(m[2]));
const rewrite = (xml, values) => { let i = 0; return xml.replace(TEXT, (_, open, __, close) => `${open.includes('xml:space') ? open : open.replace('<w:t', '<w:t xml:space="preserve"')}${enc(values[i++])}${close}`); };

async function open(buffer) {
  const zip = await JSZip.loadAsync(buffer).catch(() => { throw new Error('ده مش ملف Word (docx) سليم.'); });
  if (!zip.files['word/document.xml']) throw new Error('ده مش ملف Word (docx) سليم.');
  const names = Object.keys(zip.files).filter((n) => PARTS.test(n)).sort((a, b) => (a === 'word/document.xml' ? -1 : b === 'word/document.xml' ? 1 : a.localeCompare(b)));
  let total = 0;
  const parts = [];
  for (const name of names) {
    const xml = await zip.file(name).async('string');
    total += xml.length;
    if (total > 40_000_000) throw new Error('الملف أكبر من اللي ينفع يتعدل.');
    parts.push([name, xml]);
  }
  return { zip, parts };
}
const pack = (zip) => zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });

// الفقرات اللي فيها كلام، بترتيب ثابت.
export async function paragraphs(buffer) {
  const { parts } = await open(buffer);
  return parts.flatMap(([, xml]) => (xml.match(PARA) ?? []).map((p) => texts(p).join('')).filter((s) => s.trim()));
}

// نص جديد لكل فقرة برقمها. تنسيق الكلمة جوه الفقرة بياخد تنسيق أول جزء.
export async function rewriteParagraphs(buffer, changes) {
  const { zip, parts } = await open(buffer);
  let index = -1; let changed = 0;
  for (const [name, xml] of parts) {
    zip.file(name, xml.replace(PARA, (p) => {
      const old = texts(p);
      if (!old.join('').trim()) return p;
      index++;
      const next = changes[index];
      if (typeof next !== 'string' || !next.trim()) return p;
      changed++;
      return rewrite(p, old.map((_, i) => (i ? '' : next)));
    }));
  }
  return { buffer: await pack(zip), changed };
}

// استبدال في كل الملف، حتى لو الكلمة متقسمة على أكتر من جزء.
export async function replaceAll(buffer, find, replacement) {
  if (!find) throw new Error('اكتب الكلمة اللي هتتبدل.');
  const { zip, parts } = await open(buffer);
  let count = 0;
  for (const [name, xml] of parts) {
    zip.file(name, xml.replace(PARA, (p) => {
      const values = texts(p);
      const all = values.join('');
      const hits = [];
      for (let at = all.indexOf(find); at >= 0; at = all.indexOf(find, at + find.length)) hits.push(at);
      if (!hits.length) return p;
      count += hits.length;
      let start = 0;
      return rewrite(p, values.map((v) => {
        let out = '';
        for (let i = 0; i < v.length; i++) {
          const pos = start + i;
          const hit = hits.find((h) => pos >= h && pos < h + find.length);
          if (hit === undefined) out += v[i];
          else if (pos === hit) out += replacement;
        }
        start += v.length;
        return out;
      }));
    }));
  }
  return { buffer: await pack(zip), count };
}
