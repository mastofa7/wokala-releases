// أعضاء وخطط وأرصدة: كل عضو له مفتاح وحصة شهرية على المزودين المجانيين. مفيش تحصيل فلوس من البرنامج.
import { randomBytes, createHash } from 'node:crypto';
import { now } from './db.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, credits INTEGER NOT NULL, price TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS members (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, plan_id INTEGER NOT NULL, key_hash TEXT NOT NULL, extra INTEGER NOT NULL DEFAULT 0, paused INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS usage (id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL, credits INTEGER NOT NULL, at TEXT NOT NULL);
`;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const hash = (k) => createHash('sha256').update(k).digest('hex');
const int = (v, max) => Math.min(Math.max(Math.trunc(Number(v)) || 0, 0), max);
// رصيد واحد = 1000 حرف (دخول وخروج).
export const cost = (chars) => Math.max(Math.ceil(chars / 1000), 1);

export function createClub(store, changed = () => {}) {
  store.exec(SCHEMA);
  const month = () => `${now().slice(0, 7)}-01`;
  const used = (id) => store.get('SELECT COALESCE(SUM(credits),0) c FROM usage WHERE member_id=? AND at>=?', id, month()).c;
  const members = () => store.all('SELECT m.id,m.name,m.plan_id,m.extra,m.paused,p.name AS plan,p.credits FROM members m JOIN plans p ON p.id=m.plan_id ORDER BY m.name')
    .map((m) => ({ ...m, used: used(m.id), left: m.credits + m.extra - used(m.id) }));

  return {
    members,
    plans: () => store.all('SELECT * FROM plans ORDER BY credits'),
    savePlan({ name, credits, price }) {
      const n = clip(name, 40);
      if (!n || !int(credits, 1e7)) throw new Error('الخطة محتاجة اسم ورصيد.');
      store.run('INSERT INTO plans(name,credits,price) VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET credits=excluded.credits, price=excluded.price', n, int(credits, 1e7), clip(price, 60));
      changed();
    },
    removePlan(id) {
      if (store.get('SELECT 1 x FROM members WHERE plan_id=?', Number(id))) throw new Error('فيه أعضاء على الخطة دي.');
      store.run('DELETE FROM plans WHERE id=?', Number(id)); changed();
    },
    // المفتاح بيظهر مرة واحدة، وعندنا بصمته بس.
    addMember({ name, planId }) {
      const n = clip(name, 40);
      if (!n || !store.get('SELECT 1 x FROM plans WHERE id=?', Number(planId))) throw new Error('اكتب الاسم واختار الخطة.');
      if (store.get('SELECT 1 x FROM members WHERE name=?', n)) throw new Error('الاسم ده متسجل.');
      const key = `wk_${randomBytes(18).toString('hex')}`;
      store.run('INSERT INTO members(name,plan_id,key_hash) VALUES(?,?,?)', n, Number(planId), hash(key));
      store.audit('member_added', { name: n }); changed();
      return key;
    },
    // فاتورة نصية بلينك الدفع بتاعك؛ التحصيل نفسه برّه البرنامج، ولما توصلك الفلوس تدوس «اتدفعت».
    invoice(id) {
      const m = members().find((x) => x.id === Number(id));
      const plan = m && store.get('SELECT * FROM plans WHERE id=?', m.plan_id);
      if (!m) throw new Error('العضو مش موجود.');
      const link = store.setting('payLink', '');
      return `فاتورة اشتراك\nالاسم: ${m.name}\nالخطة: ${plan.name} (${plan.credits} رصيد)\nالمبلغ: ${plan.price || 'حسب الاتفاق'}\nالتاريخ: ${now().slice(0, 10)}${link ? `\nالدفع: ${link}` : ''}`;
    },
    paid(id) {
      const m = members().find((x) => x.id === Number(id));
      if (!m) throw new Error('العضو مش موجود.');
      const plan = store.get('SELECT * FROM plans WHERE id=?', m.plan_id);
      store.run('UPDATE members SET extra=extra+? WHERE id=?', plan.credits, m.id);
      store.audit('member_paid', { name: m.name, price: plan.price }); changed();
    },
    topUp(id, credits) { store.run('UPDATE members SET extra=extra+? WHERE id=?', int(credits, 1e7), Number(id)); changed(); },
    pause(id, on) { store.run('UPDATE members SET paused=? WHERE id=?', on ? 1 : 0, Number(id)); changed(); },
    removeMember(id) { store.run('DELETE FROM members WHERE id=?', Number(id)); changed(); },
    // يرجّع العضو لو المفتاح صح وعنده رصيد.
    enter(key) {
      const row = store.get('SELECT id FROM members WHERE key_hash=?', hash(String(key ?? '')));
      const m = row && members().find((x) => x.id === row.id);
      if (!m) return null;
      if (m.paused) throw Object.assign(new Error('العضوية متوقفة.'), { code: 403 });
      if (m.left <= 0) throw Object.assign(new Error('الرصيد خلص.'), { code: 429 });
      return m;
    },
    charge(id, chars) { store.run('INSERT INTO usage(member_id,credits,at) VALUES(?,?,?)', id, cost(chars), now()); changed(); },
  };
}
