// مكتبة الكتب: استخراج النص صفحة صفحة، تعرف على الحروف للصفحات المصورة، وبحث عربي. كله على الجهاز.
import { mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import { extname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { now } from './db.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS books (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, file TEXT NOT NULL, ext TEXT NOT NULL,
  pages INTEGER NOT NULL, page_offset INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pages (
  book_id INTEGER NOT NULL, page INTEGER NOT NULL, text TEXT NOT NULL, norm TEXT NOT NULL, source TEXT NOT NULL,
  PRIMARY KEY (book_id, page));
CREATE TABLE IF NOT EXISTS quotes (
  id INTEGER PRIMARY KEY, book_id INTEGER, book_title TEXT NOT NULL, page INTEGER NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL);
`;
export const EXTS = ['.pdf', '.docx', '.txt'];
const OCR_WORKER = fileURLToPath(new URL('./ocr-worker.cjs', import.meta.url));
export const LANG_DIR = fileURLToPath(new URL('../../assets/ocr/', import.meta.url));
const CHUNK = 1800;

// توحيد الكتابة للبحث: من غير تشكيل ولا تطويل، والألفات والياء والتاء المربوطة شكل واحد.
export const normalize = (s) => String(s ?? '').normalize('NFKC')
  .replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640\u200c-\u200f\u202a-\u202e]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/\s+/g, ' ').trim().toLowerCase();

const chunks = (text) => {
  const out = []; let cur = '';
  for (const para of String(text).split(/\n+/)) {
    if (cur && cur.length + para.length > CHUNK) { out.push(cur); cur = ''; }
    cur += (cur ? '\n' : '') + para;
  }
  if (cur.trim()) out.push(cur);
  return out;
};

const openPdf = async (path) => {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  // pdfjs عايز مسار منتهي بشرطة مايلة لقدام.
  const dir = (name) => fileURLToPath(new URL(`../../node_modules/pdfjs-dist/${name}/`, import.meta.url)).replaceAll('\\', '/');
  return getDocument({
    data: new Uint8Array(readFileSync(path)), isEvalSupported: false, verbosity: 0,
    cMapUrl: dir('cmaps'), cMapPacked: true, standardFontDataUrl: dir('standard_fonts'), wasmUrl: dir('wasm'),
  }).promise;
};

// ملفات PDF كتير بتخزّن العربي حرف حرف من الشمال لليمين، فبنعيد ترتيب كل سطر من موضعه على الصفحة.
export function pageText(items) {
  const lines = [];
  for (const it of items) {
    if (!it.str) continue;
    const y = it.transform[5];
    const size = Math.abs(it.transform[3]) || it.height || 10;
    let line = lines.find((l) => Math.abs(l.y - y) < l.size * 0.45);
    if (!line) lines.push(line = { y, size, items: [] });
    line.items.push(it);
  }
  return lines.sort((a, b) => b.y - a.y).map(({ items }) => {
    let row = items;
    // التشكيل بيتركّب بعد الحرف اللي واقع تحته.
    const isMark = (i) => /^ *[\u064b-\u0652\ufe70-\ufe7f]+$/.test(i.str);
    const marks = row.filter(isMark);
    row = row.filter((i) => !isMark(i));
    if (!row.length) return '';
    const byX = [...row].sort((a, b) => a.transform[4] - b.transform[4]);
    if (!row.some((i) => /[\u0600-\u06ff\ufb50-\ufdff\ufe70-\ufeff]/.test(i.str))) return byX.map((i) => i.str).join('');
    const out = []; let run = [];
    // الأرقام والإنجليزي جوه السطر العربي بيفضلوا من الشمال لليمين.
    const flush = () => { out.push(...run.reverse()); run = []; };
    for (const it of byX.reverse()) {
      if (/^[0-9A-Za-z\u0660-\u0669.,:/-]+$/.test(it.str) && /[0-9A-Za-z\u0660-\u0669]/.test(it.str)) run.push(it);
      else { flush(); out.push(it); }
    }
    flush();
    const parts = out.map((i) => i.str);
    for (const m of marks) {
      const c = m.transform[4] + m.width / 2;
      const distance = (i) => Math.max(i.transform[4] - c, c - i.transform[4] - i.width, 0);
      let best = 0;
      out.forEach((i, k) => { if (i.str.trim() && distance(i) < distance(out[best])) best = k; });
      parts[best] += m.str.normalize('NFKC').trim();
    }
    return parts.join('');
  }).join('\n').normalize('NFKC').replace(/[ \t]+/g, ' ').trim();
}

async function pdfPages(path) {
  const doc = await openPdf(path);
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const { items } = await page.getTextContent({ disableNormalization: true });
    pages.push(pageText(items));
    page.cleanup();
  }
  await doc.loadingTask.destroy();
  return pages;
}

export async function renderPage(path, pageNo, scale = 2.5) {
  const { createCanvas } = await import('@napi-rs/canvas');
  const doc = await openPdf(path);
  try {
    const page = await doc.getPage(pageNo);
    let viewport = page.getViewport({ scale });
    // حد للحجم عشان الرام.
    const longest = Math.max(viewport.width, viewport.height);
    if (longest > 3200) viewport = page.getViewport({ scale: scale * 3200 / longest });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
    return canvas.toBuffer('image/png');
  } finally { await doc.loadingTask.destroy(); }
}

export function createLibrary(store, changed = () => {}) {
  for (const statement of SCHEMA.split(';')) if (statement.trim()) store.run(statement);
  const dir = join(store.dir, 'books');
  mkdirSync(dir, { recursive: true });
  let job = null; // تعرف واحد بس في المرة
  let failure = null; // آخر فشل، عشان يظهر على الشاشة

  const savePage = (book, page, text, source) => store.run(
    'INSERT INTO pages(book_id,page,text,norm,source) VALUES(?,?,?,?,?) ON CONFLICT(book_id,page) DO UPDATE SET text=excluded.text, norm=excluded.norm, source=excluded.source',
    book, page, text, normalize(text), source);
  const book = (id) => {
    const b = store.get('SELECT * FROM books WHERE id=?', Number(id));
    if (!b) throw new Error('الكتاب مش موجود.');
    return b;
  };

  return {
    dir,
    book,
    // path: ملف اتحفظ جوه فولدر الكتب بالفعل.
    async add(path, name) {
      const ext = extname(name).toLowerCase();
      let pages;
      try {
        if (ext === '.pdf') pages = await pdfPages(path);
        else if (ext === '.docx') {
          const mammoth = (await import('mammoth')).default;
          pages = chunks((await mammoth.extractRawText({ path })).value);
        } else if (ext === '.txt') pages = chunks(readFileSync(path, 'utf8'));
        else throw new Error('الملفات المقبولة: PDF و Word و TXT.');
        if (!pages.length) throw new Error('الملف فاضي.');
      } catch (e) { unlinkSync(path); throw e; }
      const id = Number(store.run('INSERT INTO books(title,file,ext,pages,created_at) VALUES(?,?,?,?,?)',
        name.slice(0, name.length - ext.length).slice(0, 200), basename(path), ext, pages.length, now()).lastInsertRowid);
      pages.forEach((text, i) => savePage(id, i + 1, text, 'text'));
      store.audit('book_added', { book: id, pages: pages.length });
      changed();
      return id;
    },
    list: () => store.all(`SELECT b.id,b.title,b.ext,b.pages,b.page_offset,
      (SELECT COUNT(*) FROM pages p WHERE p.book_id=b.id AND length(p.text)<40) AS empty,
      (SELECT COUNT(*) FROM pages p WHERE p.book_id=b.id AND p.source='ocr') AS ocr
      FROM books b ORDER BY b.id DESC`),
    failure: () => failure,
    job: () => (job ? { book: job.book, done: job.done, total: job.total } : null),
    page(id, n) {
      const b = book(id);
      const p = store.get('SELECT page,text,source FROM pages WHERE book_id=? AND page=?', b.id, Number(n));
      if (!p) throw new Error('الصفحة مش موجودة.');
      return { ...p, title: b.title, pages: b.pages, printed: p.page + b.page_offset, pdf: b.ext === '.pdf' };
    },
    image(id, n) {
      const b = book(id);
      if (b.ext !== '.pdf' || !(Number(n) >= 1 && Number(n) <= b.pages)) throw new Error('مفيش صورة للصفحة دي.');
      return renderPage(join(dir, b.file), Number(n), 1.4);
    },
    search(query, bookId) {
      const words = normalize(query).split(' ').filter(Boolean).slice(0, 8);
      if (!words.length) return [];
      const where = words.map(() => "p.norm LIKE ? ESCAPE '\\'").join(' AND ');
      const params = words.map((w) => `%${w.replace(/[\\%_]/g, '\\$&')}%`);
      if (bookId) params.push(Number(bookId));
      return store.all(`SELECT p.book_id, b.title, p.page, p.page + b.page_offset AS printed, p.text, p.source FROM pages p JOIN books b ON b.id=p.book_id
        WHERE ${where} ${bookId ? 'AND p.book_id=?' : ''} ORDER BY p.book_id, p.page LIMIT 100`, ...params)
        .map(({ text, ...r }) => ({ ...r, snippet: snippet(text, words) }));
    },
    setOffset(id, offset) {
      const value = Math.trunc(Number(offset));
      if (!Number.isFinite(value) || Math.abs(value) > 100_000) throw new Error('الفرق لازم يكون رقم.');
      store.run('UPDATE books SET page_offset=? WHERE id=?', value, book(id).id);
      changed();
    },
    remove(id) {
      const b = book(id);
      if (job?.book === b.id) job.cancel = true;
      store.run('DELETE FROM pages WHERE book_id=?', b.id);
      store.run('DELETE FROM books WHERE id=?', b.id);
      // النسخة اللي جوه البرنامج بس؛ ملفك الأصلي مابيتلمسش. النقول المحفوظة بتفضل.
      unlinkSync(join(dir, b.file));
      store.audit('book_removed', { book: b.id });
      changed();
    },
    ocr(id, from, to) {
      const b = book(id);
      if (b.ext !== '.pdf') throw new Error('التعرف على الحروف لملفات PDF المصورة بس.');
      if (job) throw new Error('فيه تعرف شغال دلوقتي، استنى أو وقّفه.');
      const first = Math.max(1, Math.trunc(Number(from)) || 1);
      const last = Math.min(b.pages, Math.trunc(Number(to)) || b.pages);
      if (last < first) throw new Error('مدى الصفحات غلط.');
      failure = null;
      job = { book: b.id, done: 0, total: last - first + 1, cancel: false };
      const mine = job;
      changed();
      mine.promise = (async () => {
        let worker = null;
        try {
          const { createWorker } = (await import('tesseract.js')).default;
          worker = await createWorker('ara', 1, { workerPath: OCR_WORKER, errorHandler: () => {}, langPath: LANG_DIR, cachePath: store.dir, gzip: false, cacheMethod: 'none' });
          for (let n = first; n <= last && !mine.cancel; n++) {
            const { data } = await worker.recognize(await renderPage(join(dir, b.file), n));
            if (mine.cancel) break;
            savePage(b.id, n, data.text.trim(), 'ocr');
            mine.done++;
            changed();
          }
        } catch (e) {
          failure = { book: b.id, message: e.message };
          store.audit('ocr_error', { book: b.id, error: e.message });
        } finally {
          await worker?.terminate();
          job = null;
          changed();
        }
      })();
      store.audit('ocr_started', { book: b.id, from: first, to: last });
    },
    cancelOcr() { if (job) job.cancel = true; },
    idle: () => job?.promise ?? Promise.resolve(),
    quotes: () => store.all('SELECT * FROM quotes ORDER BY id'),
    addQuote(id, page, text) {
      const b = book(id);
      const value = String(text ?? '').trim().slice(0, 8000);
      if (!value) throw new Error('حدّد النص الأول.');
      const p = this.page(b.id, page);
      // النقل لازم يكون موجود فعلًا في الصفحة، عشان مايتنسبش لكتاب كلام مش فيه.
      if (!normalize(p.text).includes(normalize(value))) throw new Error('النص ده مش موجود في الصفحة دي.');
      store.run('INSERT INTO quotes(book_id,book_title,page,text,created_at) VALUES(?,?,?,?,?)', b.id, b.title, p.printed, value, now());
      changed();
    },
    removeQuote(id) { store.run('DELETE FROM quotes WHERE id=?', Number(id)); changed(); },
  };
}

function snippet(text, words) {
  const flat = text.replace(/\s+/g, ' ');
  // أقرب موضع لأول كلمة، على النص الموحّد تقريبًا.
  const at = Math.max(0, normalize(flat).indexOf(words[0]));
  const start = Math.max(0, Math.round(at * flat.length / Math.max(1, normalize(flat).length)) - 120);
  return `${start ? '…' : ''}${flat.slice(start, start + 320)}${start + 320 < flat.length ? '…' : ''}`;
}
