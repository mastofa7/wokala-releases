// نسخة قبل أي تعديل وافقت عليه، ورجوع بزرار.
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync, readdirSync } from 'node:fs';
import { join, isAbsolute } from 'node:path';

export function createUndo(dir) {
  const root = join(dir, 'undo');
  const manifest = (id) => join(root, String(id), 'files.json');
  return {
    snapshot(id, paths) {
      const files = [...new Set(paths.filter((p) => typeof p === 'string' && isAbsolute(p)))].slice(0, 20)
        .filter((p) => !existsSync(p) || (statSync(p).isFile() && statSync(p).size < 20 * 1024 * 1024));
      if (!files.length) return;
      mkdirSync(join(root, String(id)), { recursive: true });
      writeFileSync(manifest(id), JSON.stringify(files.map((path, i) => {
        const existed = existsSync(path);
        if (existed) copyFileSync(path, join(root, String(id), String(i)));
        return { path, existed };
      })));
    },
    list: () => (existsSync(root) ? readdirSync(root).filter((id) => existsSync(manifest(id))).map((id) => ({ id: Number(id), files: JSON.parse(readFileSync(manifest(id), 'utf8')).map((f) => f.path) })) : []),
    restore(id) {
      if (!existsSync(manifest(Number(id)))) throw new Error('مفيش نسخة للتراجع.');
      const files = JSON.parse(readFileSync(manifest(Number(id)), 'utf8'));
      files.forEach((f, i) => {
        if (f.existed) copyFileSync(join(root, String(Number(id)), String(i)), f.path);
        else if (existsSync(f.path)) unlinkSync(f.path);
      });
      unlinkSync(manifest(Number(id)));
      return { restored: files.length };
    },
  };
}
