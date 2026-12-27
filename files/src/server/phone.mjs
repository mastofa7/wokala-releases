// رابط الموبايل: كل طلب ورد متشفّر AES-256-GCM بمفتاح اتنقل مرة واحدة برمز QR.
// مقفول افتراضيًا، وبيقبل عناوين الشبكة المحلية وTailscale بس.
import { createServer } from 'node:http';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';

// مستويات: 0 مشاهدة، 1 موافقة ورفض، 2 إرسال أوامر وإعادة تشغيل. الإيقاف الطارئ مسموح في أي مستوى.
const NEEDS = { state: 0, stop: 0, decide: 1, submit: 2, resume: 2 };
const WINDOW_MS = 60_000;

export function seal(key, aad, data) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(aad));
  return Buffer.concat([iv, c.update(data), c.final(), c.getAuthTag()]);
}

export function open(key, aad, box) {
  const d = createDecipheriv('aes-256-gcm', key, box.subarray(0, 12));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(box.subarray(-16));
  return Buffer.concat([d.update(box.subarray(12, -16)), d.final()]);
}

export function isPrivate(address) {
  const ip = String(address).replace(/^::ffff:/, '');
  const [a, b] = ip.split('.').map(Number);
  return ip === '::1' || a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
}

export function localAddresses() {
  return Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal && isPrivate(i.address)).map((i) => i.address);
}

export function createPhoneLink({ getKey, getLevel, ops, audit }) {
  const seen = new Map(); // منع إعادة إرسال نفس الطلب
  let server = null;
  let failures = 0; let failedAt = 0;

  function handle(body) {
    const key = getKey();
    if (!key) throw new Error('unpaired');
    const msg = JSON.parse(open(key, 'req', body).toString('utf8'));
    const now = Date.now();
    for (const [n, at] of seen) if (now - at > WINDOW_MS * 2) seen.delete(n);
    if (typeof msg.n !== 'string' || msg.n.length < 16 || seen.has(msg.n) || Math.abs(now - msg.ts) > WINDOW_MS) throw new Error('replay');
    seen.set(msg.n, now);
    let reply;
    try {
      if (!Object.hasOwn(NEEDS, msg.op)) throw new Error('طلب غير معروف');
      if (getLevel() < NEEDS[msg.op]) throw new Error('صلاحية الموبايل ما تسمحش. غيّرها من الكمبيوتر.');
      if (msg.op !== 'state') audit('phone', { op: msg.op });
      reply = { ok: true, data: ops[msg.op](msg.args ?? {}) ?? null, level: getLevel() };
    } catch (e) {
      reply = { ok: false, error: e.message };
    }
    return seal(key, `res${msg.n}`, Buffer.from(JSON.stringify(reply)));
  }

  return {
    handle,
    get port() { return server?.address()?.port ?? null; },
    start(port = 47700) {
      if (server) return Promise.resolve(this.port);
      server = createServer(async (req, res) => {
        const end = (code, data) => { res.writeHead(code); res.end(data); };
        if (!isPrivate(req.socket.remoteAddress) || req.method !== 'POST' || req.url !== '/m') return end(404);
        if (failures >= 20 && Date.now() - failedAt < WINDOW_MS) return end(429);
        const chunks = []; let size = 0;
        for await (const c of req) { size += c.length; if (size > 64_000) return end(413); chunks.push(c); }
        try { end(200, handle(Buffer.concat(chunks))); } catch {
          failures = Date.now() - failedAt > WINDOW_MS ? 1 : failures + 1;
          failedAt = Date.now();
          end(401);
        }
      });
      return new Promise((resolve, reject) => {
        server.once('error', (e) => { server = null; reject(e); });
        server.listen(port, '0.0.0.0', () => resolve(server.address().port));
      });
    },
    stop() {
      server?.closeAllConnections();
      server?.close();
      server = null;
    },
  };
}
