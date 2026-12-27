// الحسابات: GitHub، والنشر المجدول (قناة تليجرام، Mastodon، أو أي رابط استقبال). التوكنات في خزنة ويندوز بس، وكل نشر بموافقة.
import { now } from './db.mjs';
import { redact } from './secrets.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS posts (id INTEGER PRIMARY KEY, target TEXT NOT NULL, address TEXT NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting', note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
`;
export const TARGETS = ['telegram', 'mastodon', 'webhook'];
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const SECRET = 'account-';

function checkAddress(target, address) {
  const a = clip(address, 500);
  if (target === 'telegram') { if (!/^(@[A-Za-z0-9_]{5,}|-100\d{6,})$/.test(a)) throw new Error('اكتب اسم القناة كده: ‎@channel'); return a; }
  let url;
  try { url = new URL(a); } catch { throw new Error('العنوان مش صحيح.'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('العنوان لازم https ومن غير كلمة سر.');
  return target === 'mastodon' ? url.origin : url.href;
}

export function createAccounts(store, { keys = null, telegramToken = () => null, approve, fetchFn = fetch, changed = () => {} } = {}) {
  store.exec(SCHEMA);
  // لو البرنامج اتقفل وهو مستني موافقة، المنشور يرجع للانتظار.
  store.run("UPDATE posts SET status='waiting' WHERE status='sending'");

  const token = (name) => keys?.get(SECRET + name) ?? '';
  function saveToken(name, value) {
    if (!['github', 'mastodon'].includes(name)) throw new Error('حساب غير معروف.');
    if (!keys) throw new Error('حفظ المفاتيح مش متاح هنا.');
    const v = clip(value, 400);
    if (v && !/^[\x21-\x7e]{8,400}$/.test(v)) throw new Error('التوكن شكله مش صحيح.');
    keys.set(SECRET + name, v);
    store.setSetting(`account_${name}`, Boolean(v));
    store.audit('account_saved', { account: name, on: Boolean(v) }); changed();
  }

  async function call(url, { method = 'GET', headers = {}, body } = {}) {
    const res = await fetchFn(url, { method, headers, body: body && JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(30_000) });
    const text = await res.text();
    if (!res.ok) throw new Error(`الخدمة ردت بخطأ ${res.status}: ${redact(text).slice(0, 200)}`);
    try { return JSON.parse(text); } catch { return text; }
  }

  const gh = (path, options = {}) => call(`https://api.github.com${path}`, {
    ...options,
    headers: { accept: options.accept ?? 'application/vnd.github+json', 'user-agent': 'wokala', ...(token('github') ? { authorization: `Bearer ${token('github')}` } : {}), ...(options.body ? { 'content-type': 'application/json' } : {}) },
  });
  const repo = (r) => { const v = clip(r, 140); if (!REPO.test(v)) throw new Error('اكتب المستودع كده: owner/name'); return v; };
  const num = (n) => { const v = Number(n); if (!Number.isInteger(v) || v < 1) throw new Error('رقم الطلب مش صحيح.'); return v; };

  async function send(post) {
    if (post.target === 'telegram') {
      const bot = telegramToken();
      if (!bot) throw new Error('وصّل بوت تليجرام من «الربط» الأول.');
      await call(`https://api.telegram.org/bot${bot}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: { chat_id: post.address, text: post.text.slice(0, 4096) } });
    } else if (post.target === 'mastodon') {
      if (!token('mastodon')) throw new Error('حط توكن Mastodon الأول.');
      await call(`${post.address}/api/v1/statuses`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token('mastodon')}` }, body: { status: post.text.slice(0, 500) } });
    } else await call(post.address, { method: 'POST', headers: { 'content-type': 'application/json' }, body: { text: post.text } });
  }

  async function publish(id) {
    const post = store.get("SELECT * FROM posts WHERE id=? AND status IN ('waiting','failed','rejected')", Number(id));
    if (!post) return false;
    const set = (status, note = '') => { store.run('UPDATE posts SET status=?, note=? WHERE id=?', status, redact(note).slice(0, 300), post.id); changed(); };
    set('sending');
    const ok = await approve({ kind: 'other', title: `نشر على ${post.target} (${post.address.slice(0, 80)})`, detail: post.text });
    if (!ok) { set('rejected'); return false; }
    try { await send(post); set('sent'); store.audit('published', { post: post.id, target: post.target }); return true; }
    catch (e) { set('failed', e.message); store.audit('publish_failed', { post: post.id, error: e.message }); return false; }
  }

  return {
    saveToken, publish,
    add({ target, address, text, at }) {
      if (!TARGETS.includes(target)) throw new Error('اختار مكان النشر.');
      const body = clip(text, 5000);
      if (!body) throw new Error('اكتب نص المنشور.');
      const when = at ? new Date(at) : new Date();
      if (Number.isNaN(when.getTime())) throw new Error('الموعد مش صحيح.');
      const id = Number(store.run('INSERT INTO posts(target,address,text,at,created_at) VALUES(?,?,?,?,?)', target, checkAddress(target, address), body, when.toISOString(), now()).lastInsertRowid);
      changed();
      return id;
    },
    remove(id) { store.run('DELETE FROM posts WHERE id=?', Number(id)); changed(); },
    posts: () => store.all('SELECT * FROM posts ORDER BY id DESC LIMIT 50'),
    tick() {
      for (const p of store.all("SELECT id FROM posts WHERE status='waiting' AND at <= ?", new Date().toISOString())) publish(p.id).catch((e) => store.audit('publish_failed', { post: p.id, error: e.message }));
    },
    async repoOverview(name) {
      const r = repo(name);
      const [info, items] = await Promise.all([gh(`/repos/${r}`), gh(`/repos/${r}/issues?state=open&per_page=30`)]);
      return { name: info.full_name, private: info.private, items: items.map((i) => ({ number: i.number, title: i.title, pr: Boolean(i.pull_request), user: i.user?.login })) };
    },
    async pullDiff(name, number) {
      const diff = await gh(`/repos/${repo(name)}/pulls/${num(number)}`, { accept: 'application/vnd.github.diff' });
      return String(diff).slice(0, 60_000);
    },
    async comment(name, number, text) {
      const r = repo(name); const n = num(number); const body = clip(text, 20_000);
      if (!body) throw new Error('اكتب التعليق.');
      if (!token('github')) throw new Error('حط توكن GitHub الأول.');
      if (!(await approve({ kind: 'other', title: `تعليق على ${r} رقم ${n}`, detail: body }))) return false;
      await gh(`/repos/${r}/issues/${n}/comments`, { method: 'POST', body: { body } });
      store.audit('github_comment', { repo: r, number: n });
      return true;
    },
  };
}
