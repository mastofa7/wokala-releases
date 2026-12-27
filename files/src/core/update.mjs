// التحديث: قايمة ملفات موقّعة (Ed25519)، وبينزّل اللي اتغير بس. مفيش update.json = مفيش تحديث.
import { createHash, verify } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync, renameSync, copyFileSync } from 'node:fs';
import { join, dirname, normalize, isAbsolute } from 'node:path';

const sha = (data) => createHash('sha256').update(data).digest('hex');
const safe = (path) => {
  const clean = normalize(path);
  if (isAbsolute(clean) || clean.startsWith('..') || clean.includes(':') || clean === '.' || ['node.exe', 'wokala.exe'].includes(clean.toLowerCase())) throw new Error(`مسار مرفوض في التحديث: ${path}`);
  return clean;
};
const newer = (a, b) => {
  const [x, y] = [a, b].map((v) => String(v).split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

export function createUpdater(root, dataDir, { fetchFn = fetch, changed = () => {} } = {}) {
  const configFile = join(root, 'update.json');
  const config = existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : null;
  const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
  let status = { state: 'idle' };
  const set = (next) => { status = next; changed(); };

  async function get(name) {
    const base = config.url.endsWith('/') ? config.url : `${config.url}/`;
    if (!base.startsWith('https://')) throw new Error('رابط التحديث لازم https.');
    const res = await fetchFn(new URL(name.split(/[\\/]/).map(encodeURIComponent).join('/'), base), { signal: AbortSignal.timeout(300_000) });
    if (!res.ok) throw new Error(`التحديث مش متاح (${res.status}).`);
    return Buffer.from(await res.arrayBuffer());
  }

  return {
    enabled: Boolean(config),
    state: () => ({ enabled: Boolean(config), version, ...status }),
    async check() {
      if (!config) throw new Error('التحديث لسه مش متظبط.');
      const raw = await get('manifest.json');
      const signature = Buffer.from((await get('manifest.sig')).toString('utf8').trim(), 'base64');
      // التوقيع بيتفحص قبل ما نقرا أي حاجة من القايمة.
      if (!verify(null, raw, config.publicKey, signature)) throw new Error('توقيع التحديث غلط، فاترفض.');
      const manifest = JSON.parse(raw.toString('utf8'));
      if (!newer(manifest.version, version)) { set({ state: 'current' }); return { available: false }; }
      const files = Object.entries(manifest.files).map(([path, f]) => ({ path: safe(path), ...f }))
        .filter((f) => !existsSync(join(root, f.path)) || sha(readFileSync(join(root, f.path))) !== f.sha256);
      set({ state: 'available', next: manifest.version, files, size: files.reduce((n, f) => n + f.size, 0) });
      return { available: true };
    },
    // كل الملفات بتتنزل وتتفحص الأول، وبعدين بتتبدل. لو أي حاجة وقعت مفيش حاجة بتتغير.
    async apply() {
      if (status.state !== 'available') throw new Error('دوّر على تحديث الأول.');
      const { files, next, size } = status;
      const staging = join(dataDir, 'update');
      const backup = join(dataDir, `before-update-${version}`);
      rmSync(staging, { recursive: true, force: true });
      let done = 0;
      try {
        for (const f of files) {
          set({ state: 'downloading', next, files, size, done });
          const data = await get(`files/${f.path.replaceAll('\\', '/')}`);
          if (sha(data) !== f.sha256) throw new Error(`بصمة «${f.path}» مش مطابقة.`);
          mkdirSync(dirname(join(staging, f.path)), { recursive: true });
          writeFileSync(join(staging, f.path), data);
          done += data.length;
        }
      } catch (e) { set({ state: 'idle' }); rmSync(staging, { recursive: true, force: true }); throw e; }
      const replaced = [];
      try {
        for (const f of files) {
          const target = join(root, f.path);
          mkdirSync(dirname(target), { recursive: true });
          if (existsSync(target)) { mkdirSync(dirname(join(backup, f.path)), { recursive: true }); copyFileSync(target, join(backup, f.path)); }
          renameSync(join(staging, f.path), target);
          replaced.push(f.path);
        }
      } catch (e) {
        for (const path of replaced) if (existsSync(join(backup, path))) copyFileSync(join(backup, path), join(root, path));
        set({ state: 'idle' });
        throw new Error(`التحديث فشل واترجع القديم. ${e.message}`);
      }
      rmSync(staging, { recursive: true, force: true });
      set({ state: 'restart', next });
    },
  };
}
