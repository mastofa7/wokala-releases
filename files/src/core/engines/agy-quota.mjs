// حصة Antigravity من الأمر الرسمي `agy usage --json` (مابيصرفش توكنات).
import { execFileSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { findAgy } from './acp-client.mjs';

export function readQuota() {
  const raw = execFileSync(findAgy(), ['usage', '--json'], { encoding: 'utf8', timeout: 60_000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  return parse(raw);
}

// نفس القراءة من غير ما توقف الخادم.
export async function readQuotaAsync() {
  const pending = promisify(execFile)(findAgy(), ['usage', '--json'], { encoding: 'utf8', timeout: 60_000, windowsHide: true });
  pending.child.stdin.end(); // من غير كده agy بتفضل مستنية إدخال
  const { stdout } = await pending;
  return parse(stdout);
}

function parse(raw) {
  const groups = JSON.parse(raw)?.command?.data?.groups ?? [];
  return groups.flatMap((g) => g.buckets.map((b) => ({
    group: g.name,
    window: b.window,
    remaining: b.remaining_fraction,
    resetsAt: b.reset_time,
  })));
}

export function formatQuota(buckets) {
  const names = { weekly: 'الأسبوعية', '5h': 'بتاعة الخمس ساعات' };
  return buckets.map((b) => `[الحصة ${names[b.window] ?? b.window}] فاضل ${Math.round(b.remaining * 100)}% وبترجع ${new Date(b.resetsAt).toLocaleString('ar-EG')}`).join('\n');
}
