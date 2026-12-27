// صندوق المهام للعقول الخارجية: موصل Claude Desktop، والتسليم اليدوي (Muse).
import { now } from './db.mjs';
import { redact } from './secrets.mjs';

const LEASE_MS = 30 * 60_000;
export const BRAINS = {
  claude_desktop: { name: 'Claude (تطبيق سطح المكتب)', state: 'automated', initiator: 'human', trainsOnContent: false, url: null },
  muse: { name: 'Muse (يدوي)', state: 'manual_handoff', initiator: 'human', trainsOnContent: true, url: 'https://muse.ai' },
};

export function createInbox(store, changed = () => {}) {
  const touch = (event, id) => { store.audit(event, { inbox: id }); changed(); };
  return {
    add(brain, instruction) {
      if (!BRAINS[brain]) throw new Error('عقل غير معروف.');
      const text = redact(String(instruction ?? '').trim());
      if (!text) throw new Error('اكتب المهمة الأول.');
      const id = Number(store.run("INSERT INTO inbox(brain,instruction,status,created_at,updated_at) VALUES(?,?,'pending',?,?)", brain, text, now(), now()).lastInsertRowid);
      touch('inbox_added', id);
      return id;
    },
    listPending(brain) {
      return store.all("SELECT id, substr(instruction,1,80) AS title FROM inbox WHERE brain=? AND (status='pending' OR (status='leased' AND lease_until<?)) ORDER BY id", brain, Date.now());
    },
    next(brain) {
      const next = this.listPending(brain)[0];
      if (!next) return null;
      store.run("UPDATE inbox SET status='leased', lease_until=?, updated_at=? WHERE id=?", Date.now() + LEASE_MS, now(), next.id);
      touch('inbox_leased', next.id);
      return { task_id: next.id, instruction: store.get('SELECT instruction FROM inbox WHERE id=?', next.id).instruction };
    },
    // إعادة التسليم لنفس المهمة مابتعملش ازدواج.
    submit(taskId, text, status = 'done') {
      const row = store.get('SELECT * FROM inbox WHERE id=?', taskId);
      if (!row) throw new Error('المهمة مش موجودة.');
      if (row.status === 'done') return { accepted: false, reason: 'اتسلّمت قبل كده' };
      store.run('UPDATE inbox SET status=?, reply=?, updated_at=? WHERE id=?', status === 'done' ? 'done' : 'failed', redact(String(text ?? '')).slice(0, 150_000), now(), taskId);
      touch('inbox_submitted', taskId);
      return { accepted: true };
    },
    ask(taskId, question) {
      const r = store.run("UPDATE inbox SET status='waiting_owner', question=?, updated_at=? WHERE id=? AND status<>'done'", redact(String(question ?? '')).slice(0, 4000), now(), taskId);
      if (r.changes) touch('inbox_question', taskId);
      return { recorded: Boolean(r.changes), note: 'اتسجل السؤال. انهِ الجولة، والمالك هيرد من البرنامج.' };
    },
    answer(taskId, text) {
      const row = store.get("SELECT * FROM inbox WHERE id=? AND status='waiting_owner'", taskId);
      if (!row) throw new Error('مفيش سؤال مستني.');
      store.run("UPDATE inbox SET status='pending', instruction=?, question=NULL, updated_at=? WHERE id=?",
        `${row.instruction}\n\nسؤالك: ${row.question}\nرد المالك: ${redact(String(text))}`, now(), taskId);
      touch('inbox_answered', taskId);
    },
    cancelAll() {
      store.run("UPDATE inbox SET status='cancelled', updated_at=? WHERE status IN ('pending','leased','waiting_owner')", now());
      changed();
    },
  };
}
