// تشغيل البرنامج: node src/server/start.mjs [--no-open]
import { execFileSync, spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createApp } from './app.mjs';
import { activeDir } from '../core/profiles.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
// النسخة المتسطبة بتحفظ بياناتها في AppData عشان التحديث مايلمسهاش.
const installed = existsSync(join(root, 'installed.txt'));
const baseDir = process.env.WOKALA_DATA || (installed ? join(process.env.LOCALAPPDATA, 'WokalaMostafa', 'data') : join(root, 'data'));
const { dir: dataDir, name: profile } = activeDir(baseDir);
const portFile = join(process.env.LOCALAPPDATA || dataDir, 'wokala-mostafa.port');
const secret = (...args) => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('./bridge-secret.ps1', import.meta.url)), ...args], { encoding: 'utf8', windowsHide: true }).trim();
const bridgeToken = secret();
// توكن تليجرام بيتكتب في Credential Manager عن طريق stdin، مش في سطر الأوامر.
const telegramToken = {
  get: () => secret('-Target', 'WokalaMostafa/telegram', '-ReadOnly'),
  set: (value) => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('./bridge-secret.ps1', import.meta.url)), '-Target', 'WokalaMostafa/telegram', '-FromStdin'], { input: `${value}\n`, windowsHide: true }),
};
const phoneSecret = (reset) => secret('-Target', 'WokalaMostafa/phone', ...(reset ? ['-Reset'] : []));

// مفاتيح المزودين في Credential Manager، مفتاح لكل مزود.
const ps1 = fileURLToPath(new URL('./bridge-secret.ps1', import.meta.url));
const providerKeys = {
  get: (id) => { try { return secret('-Target', `WokalaMostafa/provider-${id}`, '-ReadOnly'); } catch { return ''; } },
  set: (id, value) => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1, '-Target', `WokalaMostafa/provider-${id}`, '-FromStdin'], { input: `${value || '-'}\n`, windowsHide: true }),
};

function openWindow(url) {
  if (process.argv.includes('--no-open')) return;
  const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  // نافذة تطبيق مستقلة من غير شريط عنوان.
  spawn(edge, [`--app=${url}`], { detached: true, stdio: 'ignore' }).on('error', () => console.log('افتح الرابط في المتصفح.')).unref();
}

// نسخة واحدة بس: لو شغال بالفعل نطلب منه يفتح نافذة ونخرج.
try {
  const port = readFileSync(portFile, 'utf8').trim();
  const res = await fetch(`http://127.0.0.1:${port}/local/open`, { method: 'POST', headers: { authorization: `Bearer ${bridgeToken}` }, signal: AbortSignal.timeout(3000) });
  if (res.ok) process.exit(0);
} catch { /* مش شغال */ }

let url = '';
let app = null;
const quit = () => { app.orchestrator.stop('quit'); app.orchestrator.resume(); process.exit(0); };
// في النسخة المتسطبة مجلد الوارد في «المستندات» عشان تلاقيه.
const inboxFolder = installed ? join(process.env.USERPROFILE, 'Documents', 'وارد وكلاء مصطفى') : null;
app = createApp({ profiles: { base: baseDir, current: profile }, providerKeys, inboxFolder, dataDir, bridgeToken, phoneSecret, telegramToken, onOpen: () => openWindow(url), onQuit: quit });
const port = await app.listen(Number(process.env.WOKALA_PORT || 0));
url = `http://127.0.0.1:${port}/#t=${app.uiToken}`;
mkdirSync(dataDir, { recursive: true });
// ملف المنفذ: الجسر بيعرف منه فين البرنامج. مفيهوش أي سر.
writeFileSync(portFile, String(port));
console.log(`وكلاء مصطفى شغال: ${url}`);
openWindow(url);
process.on('SIGINT', quit);
