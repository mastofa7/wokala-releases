// ذاكرة الشاشة: لقطة كل كام دقيقة، بيتقرا نصها على جهازك، والصورة بتتمسح. مقفولة لحد ما تفتحها.
import { rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { now } from './db.mjs';
import { redact } from './secrets.mjs';

const SCHEMA = 'CREATE TABLE IF NOT EXISTS seen (id INTEGER PRIMARY KEY, source TEXT NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL);';
const OCR_WORKER = fileURLToPath(new URL('./ocr-worker.cjs', import.meta.url));

export function captureScreen(file) {
  const script = `Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$b = [System.Windows.Forms.SystemInformation]::VirtualScreen
$i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($i)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$i.Save('${file.replaceAll("'", "''")}', [System.Drawing.Imaging.ImageFormat]::Png)`;
  return new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 30_000 }, (e) => (e ? reject(new Error('اللقطة ما اتاخدتش.')) : resolve(file))));
}

export async function readText(store, file) {
  const { createWorker } = (await import('tesseract.js')).default;
  const { LANG_DIR } = await import('./books.mjs');
  const worker = await createWorker('ara', 1, { workerPath: OCR_WORKER, errorHandler: () => {}, langPath: LANG_DIR, cachePath: store.dir, gzip: false, cacheMethod: 'none' });
  try { return (await worker.recognize(readFileSync(file))).data.text; } finally { await worker.terminate(); }
}

export function createScreenMemory(store, { capture = captureScreen, read = readText, changed = () => {}, stopped = () => false } = {}) {
  store.exec(SCHEMA);
  let busy = false;
  let last = 0;

  async function snap() {
    if (busy) return null;
    busy = true;
    const file = join(store.dir, 'screen.png');
    try {
      await capture(file);
      const text = redact(String(await read(store, file)).replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim()).slice(0, 8000);
      if (!text) return null;
      store.run('INSERT INTO seen(source,text,at) VALUES(?,?,?)', 'screen', text, now());
      store.run('DELETE FROM seen WHERE at < ?', new Date(Date.now() - 30 * 86_400_000).toISOString());
      changed();
      return text.length;
    } finally { rmSync(file, { force: true }); busy = false; }
  }

  return {
    snap,
    tick() {
      const minutes = store.setting('screenEvery', 0);
      if (!minutes || stopped() || Date.now() - last < minutes * 60_000) return;
      last = Date.now();
      snap().catch((e) => store.audit('screen_error', { error: e.message }));
    },
    every(minutes) {
      const value = Math.min(Math.max(Math.trunc(Number(minutes)) || 0, 0), 120);
      store.setSetting('screenEvery', value); store.audit('screen_memory', { minutes: value }); changed();
    },
    note(source, text) {
      const clean = redact(String(text ?? '').trim()).slice(0, 20_000);
      if (!clean) throw new Error('مفيش نص.');
      store.run('INSERT INTO seen(source,text,at) VALUES(?,?,?)', String(source).slice(0, 60), clean, now()); changed();
    },
    search(q) {
      const words = String(q ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 6);
      const where = words.map(() => 'text LIKE ?').join(' AND ') || '1';
      return store.all(`SELECT id,source,at,text FROM seen WHERE ${where} ORDER BY id DESC LIMIT 30`, ...words.map((w) => `%${w}%`))
        .map((r) => { const i = words.length ? Math.max(r.text.indexOf(words[0]) - 120, 0) : 0; return { ...r, text: r.text.slice(i, i + 400) }; });
    },
    count: () => store.get('SELECT COUNT(*) n FROM seen').n,
    clear() { store.run('DELETE FROM seen'); store.audit('screen_cleared'); changed(); },
  };
}
