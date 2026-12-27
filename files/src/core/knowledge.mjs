// المعرفة: صفحات ويكي مربوطة بـ[[أسماء]] ومزامنة مع فولدر ملفات نصية، واقتراحات ذاكرة بتستنى موافقتك، وسجل النشاط.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { now } from './db.mjs';
import { redact } from './secrets.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL UNIQUE, body TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS proposals (id INTEGER PRIMARY KEY, text TEXT NOT NULL, task_id INTEGER, created_at TEXT NOT NULL);
`;
const MAX_NOTE = 100_000;
const safeTitle = (s) => String(s ?? '').replace(/[\\/:*?"<>|[\]\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+/, '').slice(0, 80).trim();
export const links = (body) => [...new Set([...String(body).matchAll(/\[\[([^\]\n]{1,80})\]\]/g)].map((m) => safeTitle(m[1])).filter(Boolean))];

export function createKnowledge(store, changed = () => {}) {
  store.exec(SCHEMA);

  function saveNote({ title, body }) {
    const t = safeTitle(title);
    if (!t) throw new Error('اكتب عنوان الصفحة.');
    store.run('INSERT INTO notes(title,body,updated_at) VALUES(?,?,?) ON CONFLICT(title) DO UPDATE SET body=excluded.body, updated_at=excluded.updated_at',
      t, redact(String(body ?? '')).slice(0, MAX_NOTE), now());
    changed();
    return t;
  }

  return {
    saveNote,
    notes: () => store.all('SELECT * FROM notes ORDER BY updated_at DESC LIMIT 500'),
    removeNote(id) { store.run('DELETE FROM notes WHERE id=?', Number(id)); store.audit('note_removed'); changed(); },
    // رسم الروابط: العقد صفحاتك (والمذكورة ولسه متكتبتش)، والخطوط هي [[الروابط]].
    graph() {
      const all = store.all('SELECT title, body FROM notes LIMIT 300');
      const names = new Set(all.map((n) => n.title));
      const edges = all.flatMap((n) => links(n.body).map((to) => [n.title, to]));
      for (const [, to] of edges) names.add(to);
      return { nodes: [...names].slice(0, 120), edges: edges.slice(0, 400) };
    },
    // فولدر الملفات: كل صفحة ملف md. الأحدث بيكسب، ومابنمسحش حاجة من الطرفين.
    sync(dir) {
      mkdirSync(dir, { recursive: true });
      let read = 0; let written = 0;
      const onDisk = new Map();
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue;
        const path = join(dir, entry.name);
        const info = statSync(path);
        if (info.size > MAX_NOTE * 3) continue;
        const title = safeTitle(entry.name.slice(0, -3));
        if (!title) continue;
        onDisk.set(title, info.mtimeMs);
        const note = store.get('SELECT body, updated_at FROM notes WHERE title=?', title);
        if (note && Date.parse(note.updated_at) >= info.mtimeMs) continue;
        const body = readFileSync(path, 'utf8');
        if (note?.body !== body) { saveNote({ title, body }); read++; }
      }
      for (const note of store.all('SELECT * FROM notes')) {
        const path = join(dir, `${note.title}.md`);
        if (onDisk.has(note.title) && onDisk.get(note.title) >= Date.parse(note.updated_at)) continue;
        writeFileSync(path, note.body, 'utf8'); written++;
      }
      return { read, written };
    },
    proposals: () => store.all('SELECT * FROM proposals ORDER BY id DESC LIMIT 100'),
    // كل سطر بيبدأ بشرطة في رد الوكيل بيبقى اقتراح. مفيش حاجة بتدخل الذاكرة من غير موافقتك.
    propose(taskId, result) {
      const lines = String(result ?? '').split('\n').map((l) => l.match(/^\s*(?:[-•*]|\d+[.)])\s+(.{8,400})$/)?.[1]?.trim()).filter(Boolean).slice(0, 15);
      for (const text of lines) store.run('INSERT INTO proposals(text,task_id,created_at) VALUES(?,?,?)', redact(text), taskId, now());
      if (lines.length) changed();
      return lines.length;
    },
    takeProposal(id) {
      const p = store.get('SELECT * FROM proposals WHERE id=?', Number(id));
      if (!p) throw new Error('الاقتراح مش موجود.');
      store.run('DELETE FROM proposals WHERE id=?', p.id); changed();
      return p.text;
    },
    // سجل النشاط: دوّر في كل اللي اتطلب واتعمل قبل كده.
    activity(query) {
      const q = `%${String(query ?? '').trim().replace(/[%_]/g, '')}%`;
      if (q.length < 4) throw new Error('اكتب كلمتين للبحث.');
      return store.all('SELECT id, prompt, result, status, created_at FROM tasks WHERE prompt LIKE ? OR result LIKE ? ORDER BY id DESC LIMIT 30', q, q)
        .map((t) => ({ ...t, prompt: t.prompt.slice(0, 200), result: (t.result ?? '').slice(0, 300) }));
    },
  };
}
