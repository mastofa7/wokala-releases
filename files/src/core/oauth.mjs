// تسجيل دخول الموصلات (MCP OAuth): تسجيل عميل تلقائي و PKCE. إنت اللي بتوافق في صفحة الخدمة، والرمز في مخزن ويندوز.
import { randomBytes, createHash } from 'node:crypto';

const b64 = (buf) => buf.toString('base64url');
const safeUrl = (value) => {
  const u = new URL(value);
  if (!(u.protocol === 'https:' || (u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname)))) throw new Error('عنوان تسجيل الدخول لازم https.');
  return u.href;
};

export function createOAuth({ keys, redirect, fetchFn = fetch }) {
  const pending = new Map();
  const getJson = async (url, init) => {
    const res = await fetchFn(url, { redirect: 'error', signal: AbortSignal.timeout(30_000), ...init });
    if (!res.ok) throw new Error(`الخدمة ردّت بخطأ ${res.status}.`);
    return res.json();
  };
  const form = (url, data) => getJson(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams(data) });

  async function discover(mcpUrl) {
    const origin = new URL(mcpUrl).origin;
    let issuer = origin;
    try { issuer = (await getJson(`${origin}/.well-known/oauth-protected-resource`)).authorization_servers?.[0] ?? origin; } catch { /* الخادم نفسه هو المصدّر */ }
    const base = safeUrl(issuer).replace(/\/$/, '');
    const meta = await getJson(`${base}/.well-known/oauth-authorization-server`).catch(() => getJson(`${base}/.well-known/openid-configuration`));
    if (!meta.registration_endpoint) throw new Error('الخدمة دي مابتسجّلش البرامج تلقائيًا، فمش هينفع تتربط من هنا.');
    return meta;
  }

  return {
    async start(id, mcpUrl) {
      if (!keys) throw new Error('حفظ الأسرار مش متاح هنا.');
      const meta = await discover(mcpUrl);
      const back = redirect();
      const client = await getJson(safeUrl(meta.registration_endpoint), { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ client_name: 'Wokala Mostafa', redirect_uris: [back], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }) });
      const verifier = b64(randomBytes(32));
      const state = b64(randomBytes(16));
      pending.set(state, { id, verifier, back, clientId: client.client_id, token: safeUrl(meta.token_endpoint), at: Date.now() });
      const url = new URL(safeUrl(meta.authorization_endpoint));
      const q = { response_type: 'code', client_id: client.client_id, redirect_uri: back, state, code_challenge: b64(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256' };
      for (const [k, v] of Object.entries(q)) url.searchParams.set(k, v);
      return url.href;
    },
    async finish(state, code) {
      const p = pending.get(String(state));
      pending.delete(String(state));
      if (!p || Date.now() - p.at > 600_000 || !code) throw new Error('طلب تسجيل الدخول انتهى. ابدأ تاني.');
      const t = await form(p.token, { grant_type: 'authorization_code', code, redirect_uri: p.back, client_id: p.clientId, code_verifier: p.verifier });
      save(p.id, t, p);
      return p.id;
    },
    async token(id) {
      const raw = keys?.get(`oauth-${id}`);
      if (!raw || raw === '-') return null;
      let s = JSON.parse(Buffer.from(raw, 'base64url').toString());
      if (s.expires && Date.now() > s.expires - 60_000 && s.refresh) {
        save(id, await form(s.tokenUrl, { grant_type: 'refresh_token', refresh_token: s.refresh, client_id: s.clientId }), { token: s.tokenUrl, clientId: s.clientId }, s.refresh);
        s = JSON.parse(Buffer.from(keys.get(`oauth-${id}`), 'base64url').toString());
      }
      return s.access;
    },
    forget(id) { keys?.set(`oauth-${id}`, ''); },
  };

  function save(id, t, p, oldRefresh) {
    if (!t.access_token) throw new Error('الخدمة مارجعتش رمز.');
    keys.set(`oauth-${id}`, b64(Buffer.from(JSON.stringify({ access: t.access_token, refresh: t.refresh_token ?? oldRefresh, expires: t.expires_in ? Date.now() + t.expires_in * 1000 : 0, tokenUrl: p.token, clientId: p.clientId }))));
  }
}
