// عميل ACP صغير من غير أي مكتبات: JSON-RPC سطر بسطر على stdin/stdout.
// بيشغّل أداة Antigravity الرسمية زي ما هي (`agy acp`) ومابيلمسش أي رمز دخول.
import { spawn, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { existsSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';

export function findAgy() {
  const local = join(process.env.LOCALAPPDATA ?? '', 'agy', 'bin', 'agy.exe');
  if (existsSync(local)) return local;
  try {
    return execFileSync('where.exe', ['agy'], { encoding: 'utf8' }).split(/\r?\n/)[0].trim();
  } catch {
    throw new Error('أداة agy مش متسطبة على الجهاز.');
  }
}

export class AcpClient {
  #child; #nextId = 1; #pending = new Map(); #stderr = '';

  constructor({ cwd, logFile, onText, onPermission, onTool, args = [] }) {
    this.onTool = onTool;
    this.args = args;
    this.cwd = cwd;
    this.logFile = logFile;
    this.onText = onText;
    this.onPermission = onPermission;
  }

  get pid() { return this.#child?.pid; }

  start() {
    // --sandbox: عزل الطرفية على مستوى الأداة نفسها.
    this.#child = spawn(findAgy(), ['acp', '--disable-telemetry', '--sandbox', ...this.args], { cwd: this.cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    // الأداة ممكن تتقفل (إيقاف طارئ) وإحنا لسه بنكتب لها: ده مايوقعش البرنامج.
    this.#child.stdin.on('error', (e) => this.#failAll(e));
    this.#child.stderr.on('data', (d) => { this.#stderr = (this.#stderr + d).slice(-4000); });
    this.#child.on('error', (e) => this.#failAll(e));
    this.#child.on('exit', (code) => this.#failAll(new Error(`agy قفلت بكود ${code}\n${this.#stderr}`)));
    createInterface({ input: this.#child.stdout }).on('line', (line) => this.#onLine(line));
  }

  request(method, params, timeoutMs = 120_000) {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`مفيش رد على ${method} خلال ${timeoutMs / 1000} ثانية\n${this.#stderr}`));
      }, timeoutMs);
      this.#pending.set(id, { resolve, reject, timer });
      this.#send({ jsonrpc: '2.0', id, method, params });
    });
  }

  stop() {
    if (!this.#child?.pid || this.#child.exitCode !== null) return;
    try {
      execFileSync('taskkill.exe', ['/PID', String(this.#child.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch { /* العملية خلصت قبلنا */ }
  }

  #send(msg) {
    if (!this.#child.stdin.writable || this.#child.exitCode !== null) return;
    this.#log('out', msg);
    this.#child.stdin.write(JSON.stringify(msg) + '\n');
  }

  #log(dir, msg) {
    if (this.logFile) appendFileSync(this.logFile, JSON.stringify({ at: new Date().toISOString(), dir, msg }) + '\n');
  }

  #failAll(err) {
    for (const p of this.#pending.values()) { clearTimeout(p.timer); p.reject(err); }
    this.#pending.clear();
  }

  #onLine(line) {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { this.#log('noise', line); return; }
    this.#log('in', msg);
    if (msg.method && msg.id !== undefined) return void this.#onAgentRequest(msg);
    if (msg.method === 'session/update') {
      const u = msg.params?.update;
      if (u?.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') this.onText?.(u.content.text);
      if (u?.sessionUpdate === 'tool_call_update' && ['completed', 'failed'].includes(u.status)) this.onTool?.(u);
      return;
    }
    const p = this.#pending.get(msg.id);
    if (!p) return;
    this.#pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.error) p.reject(Object.assign(new Error(msg.error.message), { rpc: msg.error }));
    else p.resolve(msg.result);
  }

  async #onAgentRequest(msg) {
    if (msg.method !== 'session/request_permission') {
      this.#send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'not supported' } });
      return;
    }
    // الافتراضي الرفض: المرحلة صفر مافيهاش أي صلاحية على الجهاز.
    const optionId = await this.onPermission?.(msg.params);
    const outcome = optionId ? { outcome: 'selected', optionId } : { outcome: 'cancelled' };
    this.#send({ jsonrpc: '2.0', id: msg.id, result: { outcome } });
  }
}
