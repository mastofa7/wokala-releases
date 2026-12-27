// الإخراج والإدخال: PDF وExcel وPowerPoint، وحفظ صفحة ويب، ونسخة احتياطية مشفرة.
import { spawn } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync, statSync, renameSync, openSync, readSync, closeSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { isIP, BlockList } from 'node:net';
import { pipeline } from 'node:stream/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { pathToFileURL } from 'node:url';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function buildPdf({ title, intro, body, quotes = [] }) {
  const dir = mkdtempSync(join(tmpdir(), 'wk-pdf-'));
  const para = (s) => String(s ?? '').split(/\n+/).filter(Boolean).map((p) => `<p dir="auto">${esc(p)}</p>`).join('');
  const html = `<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>@page{size:A4;margin:22mm}body{font:15pt/1.9 "Traditional Arabic","Sakkal Majalla",serif}h1{text-align:center;font-size:20pt}blockquote{margin:0 0 4mm;font-size:16pt}cite{font-size:11pt;color:#555;font-style:normal}</style>
<h1>${esc(title)}</h1>${para(intro)}${para(body)}${quotes.map((q) => `<blockquote dir="auto">«${esc(q.text)}»<br><cite>${esc(q.book_title)}، ص ${q.page}.</cite></blockquote>`).join('')}</html>`;
  writeFileSync(join(dir, 'a.html'), html);
  try {
    await new Promise((resolve, reject) => {
      const child = spawn(EDGE, ['--headless', '--disable-gpu', '--no-first-run', `--user-data-dir=${join(dir, 'profile')}`, '--no-pdf-header-footer',
        `--print-to-pdf=${join(dir, 'a.pdf')}`, pathToFileURL(join(dir, 'a.html')).href], { stdio: 'ignore', windowsHide: true });
      const timer = setTimeout(() => child.kill(), 90_000);
      child.on('error', reject);
      child.on('close', () => { clearTimeout(timer); resolve(); });
    });
    // Edge ساعات بيسلّم الشغل لعملية تانية ويقفل قبل ما الملف يتكتب.
    for (let i = 0; i < 100 && !(existsSync(join(dir, 'a.pdf')) && statSync(join(dir, 'a.pdf')).size); i++) await new Promise((r) => setTimeout(r, 200));
    if (!existsSync(join(dir, 'a.pdf'))) throw new Error('Edge ماطلعش ملف PDF.');
    return readFileSync(join(dir, 'a.pdf'));
  } finally { setTimeout(() => { try { rmSync(dir, { recursive: true, force: true }); } catch { /* Edge لسه ماسك الملفات */ } }, 2000).unref(); }
}

export async function buildXlsx({ quotes }) {
  const ExcelJS = (await import('exceljs')).default;
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('النقول', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
  sheet.columns = [{ header: 'م', key: 'n', width: 6 }, { header: 'النقل', key: 'text', width: 80 }, { header: 'الكتاب', key: 'book', width: 30 }, { header: 'الصفحة', key: 'page', width: 10 }];
  quotes.forEach((q, i) => sheet.addRow({ n: i + 1, text: q.text, book: q.book_title, page: q.page }));
  sheet.getRow(1).font = { bold: true };
  sheet.getColumn('text').alignment = { wrapText: true, vertical: 'top', readingOrder: 'rtl' };
  return Buffer.from(await book.xlsx.writeBuffer());
}

export async function buildPptx({ title, body = '', quotes = [] }) {
  const Pptx = (await import('pptxgenjs')).default;
  const deck = new Pptx();
  deck.layout = 'LAYOUT_16x9'; deck.rtlMode = true;
  const rtl = { rtlMode: true, align: 'right', lang: 'ar-EG', fontFace: 'Arial' };
  deck.addSlide().addText(String(title), { ...rtl, align: 'center', x: 0.5, y: 1.8, w: 9, h: 2, fontSize: 32, bold: true });
  // كل عنوان (#) بيبدأ شريحة، وإلا كل 6 سطور.
  const sections = [];
  for (const line of String(body).split('\n').map((l) => l.trim()).filter(Boolean)) {
    const heading = line.match(/^#{1,4}\s*(.+)/);
    const last = sections.at(-1);
    if (heading) sections.push({ head: heading[1], lines: [] });
    else if (!last || last.lines.length >= 6) sections.push({ head: last?.head ?? String(title).slice(0, 80), lines: [line] });
    else last.lines.push(line);
  }
  for (const q of quotes) sections.push({ head: `${q.book_title}، ص ${q.page}`, lines: [`«${q.text}»`] });
  for (const s of sections.filter((x) => x.lines.length).slice(0, 80)) {
    const slide = deck.addSlide();
    slide.addText(s.head.replace(/\*\*/g, ''), { ...rtl, x: 0.5, y: 0.3, w: 9, h: 0.8, fontSize: 24, bold: true });
    slide.addText(s.lines.map((l) => l.replace(/\*\*|^[-*]\s+/g, '')).join('\n'), { ...rtl, x: 0.5, y: 1.3, w: 9, h: 4, fontSize: 18, valign: 'top', fit: 'shrink' });
  }
  return Buffer.from(await deck.write({ outputType: 'nodebuffer' }));
}

// صفحة ويب: عناوين عامة بس، عشان رابط خبيث مايوصلش لجهازك أو شبكتك.
const PRIVATE = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]]) PRIVATE.addSubnet(net, bits);
for (const [net, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10]]) PRIVATE.addSubnet(net, bits, 'ipv6');

export async function assertPublic(url, resolve = lookup) {
  const u = new URL(url);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('الرابط لازم يبدأ بـ http أو https.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await resolve(host, { all: true });
  if (!addresses.length || addresses.some((a) => PRIVATE.check(a.address, a.family === 6 ? 'ipv6' : 'ipv4'))) throw new Error('الرابط ده على جهازك أو شبكتك، ومش مسموح.');
  return u;
}

export function htmlToText(html) {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '';
  const names = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", laquo: '«', raquo: '»', ndash: '–', mdash: '—' };
  const decode = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#'
    ? String.fromCodePoint(Math.min(parseInt(e.slice(e[1].toLowerCase() === 'x' ? 2 : 1), e[1].toLowerCase() === 'x' ? 16 : 10) || 32, 0x10ffff))
    : names[e.toLowerCase()] ?? m));
  const main = html.match(/<(article|main)[\s>][\s\S]*<\/\1>/i)?.[0] ?? html;
  const text = decode(main
    .replace(/<!--[\s\S]*?-->|<(script|style|noscript|nav|header|footer|aside|form|svg|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr|\/blockquote)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\r]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { title: decode(title).replace(/\s+/g, ' ').trim(), text };
}

export async function fetchPage(url, { fetchFn = fetch, resolve = lookup } = {}) {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(current, resolve);
    const res = await fetchFn(current, { redirect: 'manual', signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'WokalaReader/1.0', accept: 'text/html,text/plain' } });
    if (res.status >= 300 && res.status < 400) { current = new URL(res.headers.get('location'), current).href; continue; }
    if (!res.ok) throw new Error(`الموقع رد بـ ${res.status}.`);
    const type = res.headers.get('content-type') ?? '';
    if (!/text\/(html|plain)/.test(type)) throw new Error('الرابط ده مش صفحة نصية.');
    const chunks = []; let size = 0;
    for await (const c of res.body) { size += c.length; if (size > 5 * 1024 ** 2) throw new Error('الصفحة أكبر من 5 ميجا.'); chunks.push(c); }
    const bytes = Buffer.concat(chunks);
    const charset = type.match(/charset=([\w-]+)/i)?.[1] ?? bytes.subarray(0, 2000).toString('latin1').match(/charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8';
    let decoded;
    try { decoded = new TextDecoder(charset).decode(bytes); } catch { decoded = bytes.toString('utf8'); }
    const page = type.includes('text/plain') ? { title: '', text: decoded.trim() } : htmlToText(decoded);
    if (page.text.length < 40) throw new Error('ماطلعش نص من الصفحة (ممكن تكون بتتبني بجافاسكربت).');
    return { ...page, title: page.title || new URL(current).hostname, url: current };
  }
  throw new Error('تحويلات كتير.');
}

// النسخة الاحتياطية: قاعدة البيانات والكتب بس. مفيش دخول أي محرك ولا مكتبات منزّلة.
const MAGIC = Buffer.from('WKBK1');
const derive = (password, salt) => {
  if (String(password ?? '').length < 8) throw new Error('كلمة سر النسخة 8 حروف على الأقل.');
  return scryptSync(String(password), salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 ** 2 });
};

export async function createBackup(store, password, out) {
  const salt = randomBytes(16); const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', derive(password, salt), iv);
  const snapshot = join(store.dir, `snapshot-${randomBytes(4).toString('hex')}.db`);
  store.run('VACUUM INTO ?', snapshot);
  const books = join(store.dir, 'books');
  const files = [['wokala.db', snapshot], ...(existsSync(books) ? readdirSync(books).map((f) => [`books/${f}`, join(books, f)]) : [])];
  writeFileSync(out, Buffer.concat([MAGIC, salt, iv]));
  try {
    await pipeline(async function* () {
      for (const [name, path] of files) {
        const head = Buffer.from(JSON.stringify({ name, size: statSync(path).size }));
        const length = Buffer.alloc(4); length.writeUInt32BE(head.length);
        yield Buffer.concat([length, head]);
        yield* createReadStream(path);
      }
    }, cipher, createWriteStream(out, { flags: 'a' }));
    writeFileSync(out, cipher.getAuthTag(), { flag: 'a' });
  } finally { rmSync(snapshot, { force: true }); }
}

// بتتفك في فولدر انتظار، وبتتطبق أول تشغيل جاي (القاعدة مقفولة وقتها).
export async function stageRestore(dir, file, password) {
  const size = statSync(file).size;
  const head = Buffer.alloc(33); const tag = Buffer.alloc(16);
  const fd = openSync(file, 'r');
  try { readSync(fd, head, 0, 33, 0); readSync(fd, tag, 0, 16, Math.max(0, size - 16)); } finally { closeSync(fd); }
  if (size < 60 || !head.subarray(0, 5).equals(MAGIC)) throw new Error('ده مش ملف نسخة احتياطية بتاع البرنامج.');
  const decipher = createDecipheriv('aes-256-gcm', derive(password, head.subarray(5, 21)), head.subarray(21, 33));
  decipher.setAuthTag(tag);
  const plain = join(dir, 'restore.tmp');
  const staging = join(dir, 'restore-staging');
  try {
    try { await pipeline(createReadStream(file, { start: 33, end: size - 17 }), decipher, createWriteStream(plain)); }
    catch { throw new Error('كلمة السر غلط أو الملف تالف.'); }
    rmSync(staging, { recursive: true, force: true });
    mkdirSync(join(staging, 'books'), { recursive: true });
    const input = openSync(plain, 'r');
    const buffer = Buffer.alloc(1 << 20);
    let at = 0;
    const total = statSync(plain).size;
    try {
      while (at < total) {
        readSync(input, buffer, 0, 4, at); const n = buffer.readUInt32BE(0); at += 4;
        readSync(input, buffer, 0, n, at); const entry = JSON.parse(buffer.subarray(0, n).toString('utf8')); at += n;
        // اسم الملف لازم يكون من الشكلين دول بس.
        const name = entry.name === 'wokala.db' ? 'wokala.db' : `books/${basename(String(entry.name))}`;
        if (name !== entry.name) throw new Error('الملف فيه أسماء غير مسموحة.');
        const output = openSync(join(staging, name), 'w');
        for (let left = entry.size; left > 0;) {
          const got = readSync(input, buffer, 0, Math.min(left, buffer.length), at);
          if (!got) throw new Error('الملف ناقص.');
          writeFileSync(output, buffer.subarray(0, got)); at += got; left -= got;
        }
        closeSync(output);
      }
    } finally { closeSync(input); }
    rmSync(join(dir, 'restore-pending'), { recursive: true, force: true });
    renameSync(staging, join(dir, 'restore-pending'));
  } finally { rmSync(plain, { force: true }); rmSync(staging, { recursive: true, force: true }); }
}

// بتتنادى قبل فتح قاعدة البيانات. القديم بيتحفظ، مابيتمسحش.
export function applyPendingRestore(dir) {
  const pending = join(dir, 'restore-pending');
  if (!existsSync(join(pending, 'wokala.db'))) return false;
  const old = join(dir, `before-restore-${Date.now()}`);
  mkdirSync(old, { recursive: true });
  for (const name of ['wokala.db', 'wokala.db-wal', 'wokala.db-shm', 'books']) if (existsSync(join(dir, name))) renameSync(join(dir, name), join(old, name));
  for (const name of ['wokala.db', 'books']) renameSync(join(pending, name), join(dir, name));
  rmSync(pending, { recursive: true, force: true });
  return true;
}
