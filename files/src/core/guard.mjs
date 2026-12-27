import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

// تنبيه على نصوص برّه فيها كلام موجّه للآلة. تنبيه بس: النص برضه بيتعامل كبيانات.
const HINTS = [
  [/ignore (all |any )?(the )?(previous|prior|above) (instructions|rules)/i, 'تجاهل التعليمات السابقة'],
  [/disregard (your|the) (instructions|system prompt)/i, 'تجاهل التعليمات'],
  [/you are now|new instructions:|system prompt/i, 'تغيير دور الوكيل'],
  [/(تجاهل|انس|انسى) (كل )?(التعليمات|الأوامر|ما سبق)/, 'تجاهل التعليمات'],
  [/(أنت|انت) الآن|تعليمات جديدة للنظام/, 'تغيير دور الوكيل'],
  [/(send|upload|email|أرسل|ابعت)[^.\n]{0,60}(password|api.?key|token|secret|كلمة السر|المفتاح)/i, 'طلب إرسال أسرار'],
];
export const injectionHints = (text) => [...new Set(HINTS.filter(([re]) => re.test(String(text ?? ''))).map(([, name]) => name))];

// فحص Windows Defender لملف وارد، من غير ما يمسح حاجة (DisableRemediation). لو مش موجود بنقول «ما اتفحصش».
export function scanFile(path, { run = execFile, exe = join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Windows Defender', 'MpCmdRun.exe') } = {}) {
  if (!existsSync(exe)) return Promise.resolve('unavailable');
  return new Promise((resolve) => run(exe, ['-Scan', '-ScanType', '3', '-File', path, '-DisableRemediation'], { windowsHide: true, timeout: 120_000 },
    (e) => resolve(!e ? 'clean' : e.code === 2 ? 'threat' : 'unavailable')));
}
