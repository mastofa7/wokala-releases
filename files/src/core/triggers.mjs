// مشغّلات: «لما يحصل كذا شغّل خطوات محفوظة». المشغّل ملف جديد في فولدر، أو صفحة اتغيرت. الخطوات نفسها بتستأذن كالعادة.
import { readdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { now } from './db.mjs';

const SCHEMA = `CREATE TABLE IF NOT EXISTS triggers (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, source TEXT NOT NULL, action TEXT NOT NULL,
  seen TEXT, fired_at TEXT, error TEXT NOT NULL DEFAULT '');`;

export function createTriggers(store, { run, fetchText, changed = () => {} }) {
  store.exec(SCHEMA);
  const list = () => store.all('SELECT id,kind,source,action,fired_at,error FROM triggers ORDER BY id DESC');

  async function snapshot(kind, source) {
    if (kind === 'file') {
      if (!existsSync(source) || !statSync(source).isDirectory()) throw new Error('الفولدر مش موجود.');
      return JSON.stringify(readdirSync(source).filter((f) => !f.startsWith('~')).sort().slice(0, 5000));
    }
    return createHash('sha256').update(await fetchText(source)).digest('hex');
  }
  // الملف المتمسح مش حدث، الإضافة بس.
  const happened = (kind, before, after) => (kind === 'file' ? JSON.parse(after).some((f) => !new Set(JSON.parse(before)).has(f)) : before !== after);

  return {
    list,
    async add({ kind, source, action }) {
      if (!['file', 'page', 'task'].includes(kind)) throw new Error('نوع المشغّل غير معروف.');
      let from = String(source ?? '').trim().slice(0, 800);
      // رابط مستودع على GitHub بيتحوّل لخلاصة التعديلات بتاعته.
      const repo = kind === 'page' && from.match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
      if (repo) from = `https://github.com/${repo[1]}/${repo[2]}/commits.atom`;
      const title = String(action ?? '').trim().slice(0, 500);
      if (!from || !title) throw new Error('اكتب المصدر واسم الخطوات.');
      const seen = kind === 'task' ? '' : await snapshot(kind, from);
      store.run('INSERT INTO triggers(kind,source,action,seen) VALUES(?,?,?,?)', kind, from, title, seen);
      store.audit('trigger_added', { kind, action: title }); changed();
    },
    remove(id) { store.run('DELETE FROM triggers WHERE id=?', Number(id)); changed(); },
    // لما مهمة تخلص بنجاح وفي أمرها الكلمة دي (أو «*» لأي مهمة).
    async taskDone(task) {
      for (const t of store.all("SELECT * FROM triggers WHERE kind='task'")) {
        if (t.source !== '*' && !task.prompt.includes(t.source)) continue;
        try { await run(t.action); store.run('UPDATE triggers SET fired_at=?, error=? WHERE id=?', now(), '', t.id); }
        catch (e) { store.run('UPDATE triggers SET error=? WHERE id=?', e.message.slice(0, 200), t.id); }
        changed();
      }
    },
    async tick() {
      for (const t of store.all("SELECT * FROM triggers WHERE kind!='task'")) {
        try {
          const seen = await snapshot(t.kind, t.source);
          const fire = happened(t.kind, t.seen, seen);
          if (fire) await run(t.action);
          if (seen !== t.seen || t.error) { store.run('UPDATE triggers SET seen=?, fired_at=?, error=? WHERE id=?', seen, fire ? now() : t.fired_at, '', t.id); changed(); }
        } catch (e) {
          if (e.message !== t.error) { store.run('UPDATE triggers SET error=? WHERE id=?', e.message.slice(0, 200), t.id); changed(); }
        }
      }
    },
  };
}
