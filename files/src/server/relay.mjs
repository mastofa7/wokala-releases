// طرف الكمبيوتر من وسيط الموبايل: اتصال خارج واحد، وكل طلب جاي بيعدّي على نفس فحص ربط الشبكة المحلية.
import { createHash } from 'node:crypto';

export const roomOf = (key) => createHash('sha256').update('wokala-relay:').update(key).digest('hex');

export function cleanRelayUrl(value) {
  const text = String(value ?? '').trim().replace(/\/+$/, '');
  if (!text) return '';
  const u = new URL(text);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && u.hostname === '127.0.0.1')) throw new Error('عنوان الوسيط لازم يبدأ بـ https');
  return u.origin;
}

export function createRelayClient({ handle, Socket = globalThis.WebSocket }) {
  let socket = null; let timer = null; let ping = null; let target = null; let delay = 2000; let online = false;

  function connect() {
    const ws = new Socket(target);
    socket = ws;
    ws.addEventListener('open', () => { if (ws !== socket) return; online = true; delay = 2000; ping = setInterval(() => ws.send('ping'), 30_000); });
    ws.addEventListener('message', (event) => {
      if (event.data === 'pong') return;
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      let reply;
      try { reply = { id: msg.id, b: handle(Buffer.from(msg.b, 'base64')).toString('base64') }; } catch { reply = { id: msg.id, e: 401 }; }
      ws.send(JSON.stringify(reply));
    });
    ws.addEventListener('error', () => {});
    ws.addEventListener('close', () => {
      if (ws !== socket) return;
      online = false; clearInterval(ping);
      timer = setTimeout(connect, delay);
      delay = Math.min(delay * 2, 60_000);
    });
  }

  function stop() {
    clearTimeout(timer); clearInterval(ping);
    const ws = socket; socket = null; online = false; target = null;
    ws?.close();
  }

  return {
    get online() { return online; },
    stop,
    start(url, key) {
      const next = `${url.replace(/^http/, 'ws')}/r/${roomOf(key)}/pc`;
      if (next === target) return;
      stop();
      target = next;
      connect();
    },
  };
}
