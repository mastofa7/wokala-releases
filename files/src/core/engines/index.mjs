// محركات الوكلاء. كل محرك: run({prompt, cwd, signal, onPermission, onText}) => {text, quota?}
import { spawn, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AcpClient } from './acp-client.mjs';

export function killTree(child) {
  if (!child?.pid || child.exitCode !== null) return;
  try { execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* خلصت */ }
}

const stopped = () => new Error('اتوقفت بزرار الإيقاف');

// ١) Antigravity الرسمية غير المعدَّلة عبر agy acp.
export async function runAgy({ prompt, cwd, signal, onPermission, onText, onSpawn, geminiDir, logDir = cwd, onTool }) {
  mkdirSync(cwd, { recursive: true });
  mkdirSync(logDir, { recursive: true });
  // من غير مجلد إعدادات خاص، agy بتورث "المجلدات الموثوقة" بتاعة المالك وبتكتب ملفات من غير ما تستأذن.
  if (!geminiDir) throw new Error('agy لازم تشتغل بمجلد إعدادات معزول.');
  let text = '';
  let denied = 0;
  const client = new AcpClient({
    cwd,
    args: ['--gemini-dir', geminiDir],
    logFile: join(logDir, 'acp.jsonl'),
    onText: (t) => { text += t; onText?.(t); },
    onTool,
    onPermission: async (params) => {
      const allow = await onPermission?.(params?.toolCall ?? {});
      if (!allow) denied++;
      const want = allow ? 'allow_once' : 'reject_once';
      return params?.options?.find((o) => o.kind === want)?.optionId;
    },
  });
  if (signal?.aborted) throw stopped();
  const abort = () => client.stop();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    client.start();
    onSpawn?.(client.pid);
    await client.request('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } }, 60_000);
    const { sessionId } = await client.request('session/new', { cwd, mcpServers: [] }, 90_000);
    await client.request('session/prompt', { sessionId, prompt: [{ type: 'text', text: prompt }] }, 600_000);
    if (!text.trim() && denied) return { text: 'الوكيل وقف بعد رفض الإذن، ومرجعش أي رد.' };
    if (!text.trim()) throw new Error('agy خلصت من غير رد.');
    return { text };
  } catch (err) {
    throw signal?.aborted ? stopped() : err;
  } finally {
    signal?.removeEventListener('abort', abort);
    client.stop();
  }
}

// ٢) ملف claude الأصلي بدخول المالك، نص بس من غير أي أدوات. مابنلمسش أي رمز.
export function claudeExe() {
  return join(process.env.APPDATA ?? '', 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
}

export function runClaude({ prompt, cwd, signal, onText, onSpawn }) {
  if (!existsSync(claudeExe())) return Promise.reject(new Error('أداة claude مش متسطبة.'));
  if (signal?.aborted) return Promise.reject(stopped());
  mkdirSync(cwd, { recursive: true });
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC|CLAUDE)/i.test(k)));
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands'];
  return new Promise((resolve, reject) => {
    const child = spawn(claudeExe(), args, { cwd, env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    let result = null; let quota = null;
    const abort = () => killTree(child);
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, 600_000);
    onSpawn?.(child.pid);
    createInterface({ input: child.stdout }).on('line', (line) => {
      let e; try { e = JSON.parse(line); } catch { return; }
      if (e.type === 'rate_limit_event') quota = e.rate_limit_info?.unifiedWindows ?? null;
      if (e.type === 'result') result = e;
    });
    child.on('error', reject);
    child.on('close', () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (signal?.aborted) return reject(stopped());
      if (!result || result.is_error) return reject(Object.assign(new Error(result?.result ?? 'claude قفلت من غير نتيجة.'), { quota }));
      onText?.(result.result);
      resolve({ text: result.result, quota });
    });
    child.stdin.end(prompt);
  });
}

// ٣) وضع التمرين: وكلاء وهميين، من غير أي نت ولا حصة. بيتكتب عليه "تمرين" في كل رد.
export async function runPractice({ prompt, signal, onPermission }) {
  await new Promise((r) => setTimeout(r, 60));
  if (signal?.aborted) throw stopped();
  if (prompt.includes('[دور:مدير]')) {
    return { text: JSON.stringify({ tasks: [{ worker: 'writer', instruction: `تمرين: ${prompt.match(/أمر المالك:\n(.*)/)?.[1] ?? ''}` }] }) };
  }
  if (prompt.includes('[دور:مراجع]')) {
    return { text: JSON.stringify({ verdict: 'pass', notes: 'تمرين: المراجعة وهمية.', verified: [], assumed: ['كل الناتج تمرين'] }) };
  }
  if (prompt.includes('جرّب الموافقة')) {
    // قراءة وهمية: العامل الافتراضي مسموح له بالقراءة، فشاشة الموافقة بتظهر فعلًا.
    const ok = await onPermission?.({ kind: 'read', title: 'تمرين: قراءة ملف تجريبي', rawInput: { path: 'practice.txt' } });
    return { text: ok ? 'تمرين: وافقت، فكان هيتقرا الملف.' : 'تمرين: رفضت، فمحصلش أي حاجة.' };
  }
  return { text: 'تمرين: ده رد وهمي من عامل وهمي. مفيش حاجة اتبعتت بره جهازك.' };
}

export const ENGINES = { agy: runAgy, claude: runClaude, practice: runPractice };
