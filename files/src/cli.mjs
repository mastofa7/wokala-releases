// سطر أوامر لقيادة البرنامج وهو مفتوح. المخرج JSON. نفس قناة الموصل ونفس شروطها.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const USAGE = {
  run: ['submit_task', (a) => ({ prompt: a.join(' ') })], status: ['task_status', (a) => ({ id: a[0] })],
  playbooks: ['list_playbooks', () => ({})], play: ['run_playbook', (a) => ({ id: a[0], input: a.slice(1).join(' ') })],
  agent: ['ask_agent', (a) => ({ agent: a[0], prompt: a.slice(1).join(' ') })], pending: ['list_pending', () => ({})],
  tasks: ['recent_tasks', () => ({})], agents: ['list_agents', () => ({})], cancel: ['cancel_task', (a) => ({ id: a[0] })],
};

try {
  const [command, ...args] = process.argv.slice(2);
  if (!Object.hasOwn(USAGE, command ?? '')) throw new Error('الأوامر: run <المهمة> | status <رقم> | playbooks | play <رقم> <نص> | agent <اسم> <أمر> | pending | tasks | agents | cancel <رقم>');
  const port = process.env.WOKALA_PORT || readFileSync(join(process.env.LOCALAPPDATA, 'wokala-mostafa.port'), 'utf8').trim();
  if (!/^\d+$/.test(port)) throw new Error('البرنامج مش شغال.');
  const token = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('./server/bridge-secret.ps1', import.meta.url)), '-ReadOnly'], { encoding: 'utf8', windowsHide: true }).trim();
  const [tool, make] = USAGE[command];
  const res = await fetch(`http://127.0.0.1:${port}/bridge/${tool}`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(make(args)) });
  const data = await res.json();
  console.log(JSON.stringify(data, null, 2));
  process.exitCode = res.ok ? 0 : 1;
} catch (e) {
  console.log(JSON.stringify({ error: e.code === 'ENOENT' || e.cause ? 'البرنامج مش شغال. افتحه الأول.' : e.message }));
  process.exitCode = 1;
}
