// قاعدة SQLite المحلية (مدمجة في Node) + سجل تدقيق JSONL بيتكتب بالإضافة بس.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { redact } from './secrets.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, engine TEXT NOT NULL,
  instructions TEXT NOT NULL, permissions TEXT NOT NULL DEFAULT '[]', enabled INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY, prompt TEXT NOT NULL, engine TEXT, status TEXT NOT NULL,
  result TEXT, review TEXT, error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS steps (
  id INTEGER PRIMARY KEY, task_id INTEGER NOT NULL, agent_id TEXT NOT NULL, engine TEXT NOT NULL,
  status TEXT NOT NULL, input TEXT, output TEXT, started_at TEXT, ended_at TEXT);
CREATE TABLE IF NOT EXISTS approvals (
  id INTEGER PRIMARY KEY, task_id INTEGER, agent_id TEXT NOT NULL, kind TEXT NOT NULL,
  title TEXT NOT NULL, detail TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL, decided_at TEXT);
CREATE TABLE IF NOT EXISTS rules (
  id INTEGER PRIMARY KEY, agent_id TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL,
  created_at TEXT NOT NULL, UNIQUE(agent_id, kind, title));
CREATE TABLE IF NOT EXISTS inbox (
  id INTEGER PRIMARY KEY, brain TEXT NOT NULL, instruction TEXT NOT NULL, status TEXT NOT NULL,
  reply TEXT, question TEXT, lease_until INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
`;

const DEFAULT_AGENTS = [
  ['manager', 'المدير', 'manager', 'agy',
    'أنت مدير فريق. قسّم أمر المالك لمهام واضحة (من 1 إلى 3) ووزّعها على العمال المتاحين. لا تنفّذ المهمة بنفسك.', '[]'],
  ['researcher', 'الباحث', 'worker', 'agy',
    'أنت باحث. نفّذ المهمة المطلوبة بدقة، وافصل بين ما تحققت منه وما استنتجته.', '["read","search","fetch"]'],
  ['writer', 'الكاتب', 'worker', 'agy',
    'أنت كاتب ومحرر عربي. اكتب بوضوح واختصار، ولا تخترع مصادر.', '["read"]'],
  ['reviewer', 'المراجع', 'reviewer', 'agy',
    'أنت مراجع مستقل متشكك. دقّق الناتج مقابل أمر المالك، ولا تفترض أن المنفّذ على حق.', '[]'],
];

export const now = () => new Date().toISOString();

export function openStore(dir) {
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'wokala.db'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4000;');
  db.exec(SCHEMA);
  const insert = db.prepare('INSERT OR IGNORE INTO agents (id,name,role,engine,instructions,permissions) VALUES (?,?,?,?,?,?)');
  if (!db.prepare('SELECT COUNT(*) n FROM agents').get().n) for (const a of DEFAULT_AGENTS) insert.run(...a);

  const store = {
    dir,
    all: (sql, ...p) => db.prepare(sql).all(...p),
    get: (sql, ...p) => db.prepare(sql).get(...p),
    run: (sql, ...p) => db.prepare(sql).run(...p),
    setting(key, fallback) {
      const row = store.get('SELECT value FROM settings WHERE key=?', key);
      return row ? JSON.parse(row.value) : fallback;
    },
    setSetting(key, value) {
      store.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(value));
    },
    audit(event, data = {}) {
      appendFileSync(join(dir, `audit-${now().slice(0, 7)}.jsonl`), redact(JSON.stringify({ at: now(), event, ...data })) + '\n');
    },
    exec: (sql) => db.exec(sql),
    close: () => db.close(),
  };
  return store;
}
