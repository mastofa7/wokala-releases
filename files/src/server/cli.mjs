// سطر أوامر: يبعت مهمة للبرنامج الشغال، أو يسأل عن حالتها. الرد JSON.
//   node src/server/cli.mjs send "الأمر" [--mode quick]
//   node src/server/cli.mjs status <رقم المهمة>
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const [command, value, ...rest] = process.argv.slice(2);
if (!['send', 'status'].includes(command) || !value) {
  console.log('send "الأمر" [--mode full|quick|plan|council|goal|research|pipeline|debate|compete]\nstatus <رقم>');
  process.exit(2);
}
try {
  const token = process.env.WOKALA_TOKEN || execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('./bridge-secret.ps1', import.meta.url))], { encoding: 'utf8', windowsHide: true }).trim();
  const port = process.env.WOKALA_PORT || readFileSync(join(process.env.LOCALAPPDATA, 'wokala-mostafa.port'), 'utf8').trim();
  const mode = rest[0] === '--mode' ? rest[1] : 'full';
  const res = await fetch(`http://127.0.0.1:${Number(port)}/bridge/${command === 'send' ? 'submit_task' : 'task_status'}`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(command === 'send' ? { prompt: value, mode } : { id: Number(value) }),
  });
  const data = await res.json();
  console.log(JSON.stringify(data));
  process.exit(res.ok ? 0 : 1);
} catch (e) {
  console.log(JSON.stringify({ error: `البرنامج مش شغال أو الاتصال فشل: ${e.message}` }));
  process.exit(1);
}
