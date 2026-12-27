import { scanFile } from './guard.mjs';
// مجلد الوارد: أي كتاب يتحط فيه بيتضاف للمكتبة، وبيتنقل لـ«تم» أو «مشكلة».
import { mkdirSync, readdirSync, statSync, copyFileSync, rmSync, renameSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join, extname } from 'node:path';
import { EXTS } from './books.mjs';

export function createInfolder(store, library, dir, changed = () => {}, settle = 5000, onBook = () => {}) {
  const done = join(dir, 'تم'); const bad = join(dir, 'مشكلة');
  mkdirSync(done, { recursive: true }); mkdirSync(bad, { recursive: true });
  let busy = false; let problems = [];
  const move = (path, to, name) => renameSync(path, join(to, `${Date.now()}-${name}`));
  return {
    state: () => ({ path: dir, problems }),
    async scan() {
      if (busy) return { added: 0 };
      busy = true;
      let added = 0;
      try {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const ext = extname(entry.name).toLowerCase();
          if (!entry.isFile() || !EXTS.includes(ext)) continue;
          const path = join(dir, entry.name);
          const info = statSync(path);
          // ملف لسه بيتنسخ يستنى الجولة الجاية.
          if (settle && Date.now() - info.mtimeMs < settle) continue;
          if (info.size > 300 * 1024 ** 2) { move(path, bad, entry.name); problems.push({ name: entry.name, message: 'أكبر من 300 ميجا.' }); continue; }
          const copy = join(library.dir, `${Date.now()}-${randomBytes(4).toString('hex')}${ext}`);
          try {
            copyFileSync(path, copy);
            if (await scanFile(copy) === 'threat') { rmSync(copy, { force: true }); throw new Error('Windows Defender شاف فيه تهديد.'); }
            const id = await library.add(copy, entry.name);
            move(path, done, entry.name); added++;
            onBook(id);
          } catch (e) {
            move(path, bad, entry.name);
            problems = [...problems, { name: entry.name, message: e.message }].slice(-5);
            store.audit('inbox_file_error', { error: e.message });
          }
        }
      } finally { busy = false; changed(); }
      return { added };
    },
  };
}
