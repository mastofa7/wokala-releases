// أدوات على مجلد إنت بتختاره: ترتيب بمعاينة وتراجع، وخريطة كود، وفحص أسرار متسابة. من غير تشغيل أي حاجة جواه.
import { readdirSync, statSync, renameSync, mkdirSync, existsSync, readFileSync, lstatSync, rmdirSync } from 'node:fs';
import { join, resolve, extname, relative, parse, sep, dirname, posix } from 'node:path';
import { homedir } from 'node:os';
import { execFile } from 'node:child_process';
import { redact } from './secrets.mjs';

const KINDS = {
  'كتب ومستندات': ['.pdf', '.doc', '.docx', '.txt', '.md', '.epub', '.rtf', '.odt'],
  'جداول وعروض': ['.xls', '.xlsx', '.csv', '.ppt', '.pptx'],
  'صور': ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.tif', '.tiff', '.svg', '.heic'],
  'صوت': ['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac', '.opus'],
  'فيديو': ['.mp4', '.mkv', '.mov', '.avi', '.webm'],
  'مضغوطة': ['.zip', '.rar', '.7z', '.iso'],
  'برامج': ['.exe', '.msi', '.apk'],
};
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '__pycache__', '.venv', 'venv', 'target']);
const CODE = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.java', '.kt', '.cs', '.go', '.rs', '.php', '.rb', '.c', '.cpp', '.h', '.swift']);

// مجلد عادي بتاعك، مش قرص كامل ولا مجلدات النظام ولا مجلد المستخدم نفسه.
export function safeFolder(value) {
  const dir = resolve(String(value ?? '').trim().replace(/^"|"$/g, ''));
  if (!String(value ?? '').trim() || !existsSync(dir) || !statSync(dir).isDirectory()) throw new Error('المجلد مش موجود.');
  const lower = dir.toLowerCase();
  const system = [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData, process.env.APPDATA, process.env.LOCALAPPDATA]
    .filter(Boolean).map((p) => p.toLowerCase());
  const temp = (process.env.TEMP ?? '').toLowerCase();
  if (dir === parse(dir).root || lower === homedir().toLowerCase() || system.some((p) => (lower === p || lower.startsWith(p + sep)) && !(temp && lower.startsWith(temp + sep)))) {
    throw new Error('اختار مجلد عادي بتاعك، مش قرص كامل ولا مجلد نظام.');
  }
  return dir;
}

// خطة الترتيب: ملفات المستوى الأول بس، كل واحد لمجلد نوعه (ومعاه السنة لو طلبت). مجلداتك مابتتلمسش.
export function planOrganize(folder, { byYear = false } = {}) {
  const dir = safeFolder(folder);
  const moves = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith('.') || entry.name.toLowerCase() === 'desktop.ini') continue;
    const ext = extname(entry.name).toLowerCase();
    const kind = Object.keys(KINDS).find((k) => KINDS[k].includes(ext));
    if (!kind) continue;
    const year = byYear ? String(statSync(join(dir, entry.name)).mtime.getFullYear()) : '';
    moves.push({ from: entry.name, to: [kind, year, entry.name].filter(Boolean).join('/') });
    if (moves.length >= 1000) break;
  }
  return { dir, moves };
}

const free = (path) => {
  if (!existsSync(path)) return path;
  const { dir, name, ext } = parse(path);
  for (let i = 2; i < 1000; i++) if (!existsSync(join(dir, `${name} (${i})${ext}`))) return join(dir, `${name} (${i})${ext}`);
  throw new Error('أسماء متكررة كتير.');
};

export function applyOrganize(plan) {
  const done = [];
  for (const m of plan.moves) {
    const from = join(plan.dir, m.from);
    if (!existsSync(from) || lstatSync(from).isSymbolicLink()) continue;
    const to = free(join(plan.dir, m.to));
    mkdirSync(dirname(to), { recursive: true });
    try { renameSync(from, to); } catch { continue; } // ملف مفتوح في برنامج تاني بيتساب مكانه
    done.push({ from: m.from, to: relative(plan.dir, to) });
  }
  return { dir: plan.dir, done };
}

export function undoOrganize({ dir, done }) {
  let restored = 0;
  for (const m of [...done].reverse()) {
    const from = join(dir, m.to); const to = join(dir, m.from);
    if (!existsSync(from) || existsSync(to)) continue;
    renameSync(from, to); restored++;
    // المجلدات اللي عملناها وبقت فاضية بتتشال.
    for (let d = dirname(from); d !== dir; d = dirname(d)) { try { rmdirSync(d); } catch { break; } }
  }
  return restored;
}

function walk(dir, out = [], depth = 0) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (out.length >= 3000) break;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { if (!SKIP.has(entry.name) && depth < 8) walk(path, out, depth + 1); }
    else if (entry.isFile()) out.push(path);
  }
  return out;
}

const DEFINITION = /^\s*(?:export\s+)?(?:default\s+)?(?:public\s+|private\s+)?(?:async\s+)?(?:function\*?|class|def|interface|struct|fn|func)\s+([A-Za-z_]\w*)/gm;
const IMPORT = /(?:from\s+|require\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g;
const SECRET = [[/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'مفتاح خاص'], [/\b(?:sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35})\b/, 'مفتاح خدمة'], [/(?:password|passwd|secret|token)\s*[:=]\s*['"][^'"\s]{8,}['"]/i, 'كلمة سر أو توكن مكتوب']];

// فحص فيروسات للمجلد بـ Microsoft Defender اللي على ويندوز.
export function scanFolder(folder, run = execFile) {
  const dir = safeFolder(folder);
  const tool = join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Windows Defender', 'MpCmdRun.exe');
  if (!existsSync(tool)) throw new Error('Microsoft Defender مش موجود على الجهاز.');
  return new Promise((done, fail) => run(tool, ['-Scan', '-ScanType', '3', '-File', dir, '-DisableRemediation'], { windowsHide: true, timeout: 900_000 }, (error, stdout) => {
    if (!error) return done({ clean: true, detail: '' });
    if (error.code === 2) return done({ clean: false, detail: String(stdout).slice(-1500) });
    fail(new Error(`الفحص ماكملش (${error.code}).`));
  }));
}

export function mapCode(folder) {
  const dir = safeFolder(folder);
  const files = walk(dir);
  const rel = (p) => relative(dir, p).split(sep).join('/');
  const known = new Set(files.map(rel));
  const code = []; const edges = []; const secrets = [];
  for (const path of files) {
    const ext = extname(path).toLowerCase();
    const name = rel(path);
    if (!CODE.has(ext) && !['.env', '.json', '.yml', '.yaml', '.ini', '.ps1', '.sh'].includes(ext) && !/(^|\/)\.env/.test(name)) continue;
    if (statSync(path).size > 300_000) continue;
    const text = readFileSync(path, 'utf8');
    // بنقول مكان السر من غير ما نعرض قيمته.
    text.split('\n').forEach((line, i) => { const hit = secrets.length < 100 && SECRET.find(([re]) => re.test(line)); if (hit) secrets.push({ file: name, line: i + 1, kind: hit[1] }); });
    if (!CODE.has(ext)) continue;
    code.push({ file: name, lines: text.split('\n').length, names: [...text.matchAll(DEFINITION)].map((m) => m[1]).slice(0, 25) });
    for (const m of text.matchAll(IMPORT)) {
      const target = posix.normalize(posix.join(posix.dirname(name), m[1]));
      const found = [target, ...['.js', '.mjs', '.ts', '.tsx', '.jsx', '/index.js', '/index.ts'].map((e) => target + e)].find((t) => known.has(t));
      if (found) edges.push([name, found]);
    }
  }
  code.sort((a, b) => b.lines - a.lines);
  const summary = redact(code.slice(0, 150).map((f) => `${f.file} (${f.lines} سطر)${f.names.length ? `: ${f.names.join(', ')}` : ''}`).join('\n'));
  return { dir, files: files.length, code: code.slice(0, 300), edges: edges.slice(0, 500), secrets, summary };
}
