// التنفيذ على جهازك: أوامر ووصفات خطوات (RPA)، Git، أجهزة SSH، موبايل أندرويد. كل تشغيل بموافقتك إلا لو اخترت «تلقائي».
import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { now } from './db.mjs';
import { redact } from './secrets.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS actions (id INTEGER PRIMARY KEY, title TEXT NOT NULL, steps TEXT NOT NULL, dir TEXT NOT NULL DEFAULT '', saved INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'idle', output TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL);
`;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
// أوامر بتمسح أو تفرمت أو تقفل الجهاز: دي بتسأل حتى في «التلقائي».
const DESTRUCTIVE = /\b(remove-item|rm|del|erase|rmdir|rd|format|clear-disk|diskpart|shutdown|restart-computer|stop-computer|reg\s+delete|reset\s+--hard|clean\s+-[a-z]*f|push\s+(-f|--force)|uninstall)\b/i;

// من غير السطر ده العربي بيطلع مكسور.
const ps = (script) => ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script ? `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${script}` : '']];
const q = (s) => `'${String(s).replaceAll("'", "''")}'`;
const word = (v, re, what) => { const s = clip(v, 300); if (!re.test(s)) throw new Error(`${what} مش صحيح.`); return s; };

// كل نوع خطوة بيتحول لبرنامج ومعاملاته. مفيش نص بيعدي على cmd.
export const STEP_TYPES = {
  powershell: (s) => ps(clip(s.command, 4000)),
  open: (s) => ps(clip(s.target, 1000) && `Start-Process ${q(clip(s.target, 1000))}`),
  type: (s) => ps(clip(s.keys, 2000) && clip(s.window, 120) && `$w = New-Object -ComObject WScript.Shell; if (-not $w.AppActivate(${q(clip(s.window, 120))})) { throw 'النافذة مش موجودة' }; Start-Sleep -Milliseconds 400; $w.SendKeys(${q(clip(s.keys, 2000))})`),
  wait: (s) => ps(`Start-Sleep -Seconds ${Math.min(Math.max(Number(s.seconds) || 1, 1), 120)}`),
  git: (s) => ['git', clip(s.command, 500).split(/\s+/).filter(Boolean)],
  ssh: (s) => ['ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', word(s.host, /^[A-Za-z0-9._-]+(@[A-Za-z0-9._-]+)?$/, 'اسم الجهاز'), clip(s.command, 1000)]],
  adb: (s) => [adbPath(), clip(s.command, 500).split(/\s+/).filter(Boolean)],
  // إرسال لرابط أتمتة (n8n أو Make أو Zapier): webhook: الرابط | {json}
  webhook: (s) => ps(/^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)[:/])/.test(s.url ?? '') && `(Invoke-WebRequest -UseBasicParsing -Method Post -ContentType 'application/json; charset=utf-8' -Uri ${q(clip(s.url, 800))} -Body ([Text.Encoding]::UTF8.GetBytes(${q(clip(s.body || '{}', 4000))}))).Content`),
  python: (s) => ['python', ['-I', '-m', 'cProfile', '-s', 'cumulative', clip(s.file, 500)]],
};

function adbPath() {
  const sdk = process.env.ANDROID_HOME || 'C:\\Android\\Sdk';
  const p = join(sdk, 'platform-tools', 'adb.exe');
  return existsSync(p) ? p : 'adb';
}

export function checkSteps(steps) {
  const list = [].concat(typeof steps === 'string' ? parseSteps(steps) : steps ?? []).slice(0, 20);
  if (!list.length) throw new Error('اكتب خطوة واحدة على الأقل.');
  for (const s of list) {
    if (!Object.hasOwn(STEP_TYPES, s?.do)) throw new Error(`نوع خطوة غير معروف: ${clip(s?.do, 30)}`);
    const [, args] = STEP_TYPES[s.do](s);
    if (!args.length || args.some((a) => a === '')) throw new Error(`خطوة «${s.do}» ناقصها بيانات.`);
  }
  return list;
}

// سطر لكل خطوة: «نوع: محتوى». لـ type: «type: عنوان النافذة | المفاتيح»، ولـ ssh: «ssh: user@host | الأمر».
export function parseSteps(text) {
  return String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const m = line.match(/^([a-z]+)\s*:\s*(.+)$/);
    if (!m) throw new Error(`السطر لازم يبدأ بنوع الخطوة: ${line.slice(0, 60)}`);
    const [, kind, rest] = m;
    const [a, ...b] = rest.split('|');
    if (kind === 'type') return { do: kind, window: a.trim(), keys: b.join('|').trim() };
    if (kind === 'ssh') return { do: kind, host: a.trim(), command: b.join('|').trim() };
    if (kind === 'webhook') return { do: kind, url: a.trim(), body: b.join('|').trim() };
    const field = { open: 'target', wait: 'seconds', python: 'file' }[kind] ?? 'command';
    return { do: kind, [field]: rest.trim() };
  });
}

// الوكيل يقترح خطوات بكتلة ```wokala-steps. الاقتراح عمره ما يتنفذ من غير ما تشوفه.
export function proposedSteps(text) {
  const block = String(text ?? '').match(/```wokala-steps\n([\s\S]*?)```/)?.[1];
  if (!block) return null;
  try { return checkSteps(block); } catch { return null; }
}

export const describe = (s) => `${s.do}: ${[s.window, s.host, s.url, s.body, s.command ?? s.target ?? s.keys ?? s.file ?? s.seconds].filter(Boolean).join(' | ')}`;

export function createMachine(store, { approve, stopped = () => false, changed = () => {}, run = runProcess, vault = null } = {}) {
  store.exec(SCHEMA);
  store.run("UPDATE actions SET status='failed', output='البرنامج اتقفل وهي شغالة' WHERE status IN ('waiting','running')");
  const running = new Map();
  const get = (id) => {
    const a = store.get('SELECT * FROM actions WHERE id=?', Number(id));
    if (!a) throw new Error('الخطوات مش موجودة.');
    return { ...a, steps: JSON.parse(a.steps) };
  };
  const set = (id, status, output) => { store.run('UPDATE actions SET status=?, output=?, updated_at=? WHERE id=?', status, redact(output).slice(-20_000), now(), id); changed(); };

  function save({ title, steps, dir, saved = true }) {
    const list = checkSteps(steps);
    const folder = clip(dir, 500);
    if (folder && !(existsSync(folder) && statSync(folder).isDirectory())) throw new Error('الفولدر مش موجود.');
    const { lastInsertRowid } = store.run('INSERT INTO actions(title,steps,dir,saved,updated_at) VALUES(?,?,?,?,?)',
      clip(title, 100) || describe(list[0]).slice(0, 80), JSON.stringify(list), folder, saved ? 1 : 0, now());
    changed();
    return Number(lastInsertRowid);
  }

  async function start(id) {
    const action = get(id);
    if (stopped()) throw new Error('الإيقاف الطارئ شغال.');
    if (['waiting', 'running'].includes(action.status)) return false;
    set(action.id, 'waiting', '');
    const text = action.steps.map(describe).join('\n');
    const ok = await approve({ kind: DESTRUCTIVE.test(text) ? 'delete' : 'execute', title: `تشغيل على جهازك: ${action.title}`, detail: text, always: false, ask: DESTRUCTIVE.test(text) });
    if (!ok) { set(action.id, 'rejected', ''); return false; }
    const control = new AbortController();
    running.set(action.id, control);
    let out = '';
    set(action.id, 'running', out);
    try {
      for (const step of action.steps) {
        if (stopped()) throw new Error('اتوقف بالإيقاف الطارئ.');
        out += `› ${describe(step)}\n`;
        // {{سر:الاسم}} بيتحط وقت التشغيل بس: ما بيظهرش في الخطوات ولا الناتج ولا السجل.
        const used = [];
        const filled = Object.fromEntries(Object.entries(step).map(([k, v]) => [k, typeof v === 'string' ? v.replace(/\{\{سر:([^}]{1,40})\}\}/g, (_, name) => {
          const value = vault?.get(name);
          if (!value) throw new Error(`مفيش سر اسمه «${name}» في الخزنة.`);
          used.push(value);
          return value;
        }) : v]));
        const [cmd, args] = STEP_TYPES[step.do](filled);
        const r = await run(cmd, args, { cwd: action.dir || undefined, signal: control.signal });
        out += `${used.reduce((text, secret) => text.replaceAll(secret, '[سر]'), r.output)}\n`;
        if (r.code !== 0) throw new Error(`الخطوة وقفت برمز ${r.code}.`);
        set(action.id, 'running', out);
      }
      set(action.id, 'done', out);
      store.audit('machine_done', { action: action.id, title: action.title });
      return true;
    } catch (e) {
      set(action.id, 'failed', `${out}\n${e.message}`);
      store.audit('machine_failed', { action: action.id, error: e.message });
      return false;
    } finally { running.delete(action.id); }
  }

  return {
    save, start, get,
    list: () => store.all('SELECT * FROM actions ORDER BY id DESC LIMIT 60').map((a) => ({ ...a, steps: JSON.parse(a.steps).map(describe) })),
    stop() { for (const c of running.values()) c.abort(); },
    remove(id) { running.get(Number(id))?.abort(); store.run('DELETE FROM actions WHERE id=?', Number(id)); changed(); },
    byTitle: (title) => store.get('SELECT id FROM actions WHERE saved=1 AND title=? ORDER BY id DESC', clip(title, 100))?.id ?? null,
  };
}

export function runProcess(cmd, args, { cwd, signal, timeout = 600_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)].filter(Boolean)), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    const add = (chunk) => { output = (output + chunk).slice(-20_000); };
    child.stdout.setEncoding('utf8').on('data', add);
    child.stderr.setEncoding('utf8').on('data', add);
    child.on('error', (e) => reject(new Error(e.code === 'ENOENT' ? `البرنامج «${cmd}» مش متسطب.` : e.name === 'AbortError' ? 'اتوقف.' : e.message)));
    child.on('close', (code) => resolve({ code, output: output.trim() }));
  });
}
