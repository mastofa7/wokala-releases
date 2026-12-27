// العقل المحلي: llama.cpp ونموذج صغير على جهازك. مفيش حاجة بتخرج منه، بس هو أضعف وأبطأ بكتير من العقول التانية.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { join } from 'node:path';

const freePort = () => new Promise((resolve) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

export function createLocalEngine(packs) {
  let server = null; let idle = null;
  const stop = () => { clearTimeout(idle); server?.child.kill(); server = null; };

  async function start(signal) {
    if (server) return server;
    if (!packs.installed('local-llm')) throw new Error('نزّل «العقل المحلي» من «المكتبات» الأول.');
    const dir = packs.dir('local-llm');
    const port = await freePort(); const key = randomBytes(16).toString('hex');
    // مسار النموذج نسبي عشان العربي في اسم الفولدر.
    const child = spawn(join(dir, 'llama-server.exe'), ['-m', 'model.gguf', '--host', '127.0.0.1', '--port', String(port), '-c', '4096', '-t', '4', '--api-key', key, '--offline'],
      { cwd: dir, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let log = ''; let dead = false;
    child.stderr.on('data', (c) => { log = (log + c).slice(-3000); });
    child.on('error', (e) => { dead = true; log += e.message; });
    child.on('close', () => { dead = true; if (server?.child === child) server = null; });
    const mine = server = { child, port, key };
    for (let i = 0; i < 360; i++) {
      if (signal?.aborted) { stop(); throw new Error('اتوقفت بزرار الإيقاف'); }
      if (dead) { server = null; throw new Error(/alloc|memory/i.test(log) ? 'الرام مش كفاية للعقل المحلي. اقفل برامج تقيلة وجرّب تاني.' : `العقل المحلي ماشتغلش. ${log.slice(-200)}`); }
      try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return mine; } catch { /* لسه بيحمّل */ }
      await new Promise((r) => setTimeout(r, 500));
    }
    stop();
    throw new Error('العقل المحلي أخد وقت طويل في التحميل.');
  }

  async function run({ prompt, signal, onText }) {
    clearTimeout(idle);
    const s = await start(signal);
    try {
      const res = await fetch(`http://127.0.0.1:${s.port}/v1/chat/completions`, {
        method: 'POST', signal: AbortSignal.any([signal, AbortSignal.timeout(900_000)].filter(Boolean)),
        headers: { 'content-type': 'application/json', authorization: `Bearer ${s.key}` },
        body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], max_tokens: 1000, temperature: 0.3 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(/context|exceed/i.test(data.error?.message ?? '') ? 'النص أطول من قدرة العقل المحلي. قسّمه.' : data.error?.message ?? 'العقل المحلي رد بخطأ.');
      const text = data.choices[0].message.content.trim();
      onText?.(text);
      return { text };
    } catch (e) {
      if (signal?.aborted) { stop(); throw new Error('اتوقفت بزرار الإيقاف'); }
      throw e;
    } finally {
      // بيتقفل بعد دقيقتين سكوت عشان يرجّع الرام.
      clearTimeout(idle);
      idle = setTimeout(stop, 120_000);
      idle.unref?.();
    }
  }

  return { run, stop };
}
