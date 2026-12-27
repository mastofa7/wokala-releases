// مزامنة بين الأجهزة عن طريق فولدر مشترك (زي Drive على الكمبيوتر): ملف واحد متشفّر، والدمج إضافة بس من غير مسح.
import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, statSync, renameSync } from 'node:fs';
import { join } from 'node:path';

// الجدول ومفتاح عدم التكرار. الأسرار والمفاتيح والمحادثات مع العقول مش داخلة.
const TABLES = { personas: ['id'], prompts: ['title'], skills: ['name'], playbooks: ['name'], actions: ['title', 'steps'], memory: ['text'], plans: ['name'] };
const FILE = 'wokala-sync.bin';

export function createSync(store, changed = () => {}) {
  const columns = (table) => store.all(`PRAGMA table_info(${table})`).map((c) => c.name);
  const exportRows = () => Object.fromEntries(Object.keys(TABLES).filter((t) => columns(t).length).map((t) => [t, store.all(`SELECT * FROM ${t}`)]));

  function merge(data) {
    let added = 0;
    for (const [table, keys] of Object.entries(TABLES)) {
      const cols = columns(table);
      if (!cols.length) continue;
      for (const row of data[table] ?? []) {
        if (keys.some((k) => row[k] === undefined)) continue;
        if (store.get(`SELECT 1 x FROM ${table} WHERE ${keys.map((k) => `${k}=?`).join(' AND ')}`, ...keys.map((k) => row[k]))) continue;
        const use = cols.filter((c) => c in row && !(c === 'id' && typeof row.id === 'number'));
        // أي خطوات جاية من جهاز تاني بتتسجل واقفة: ما تشتغلش غير بإيدك.
        if (table === 'actions') Object.assign(row, { status: 'idle', output: '', saved: 0 });
        store.run(`INSERT OR IGNORE INTO ${table}(${use.join(',')}) VALUES(${use.map(() => '?').join(',')})`, ...use.map((c) => row[c]));
        added++;
      }
    }
    return added;
  }

  function run({ dir, password }) {
    const folder = String(dir ?? '').trim() || store.setting('syncDir', '');
    if (!folder || !existsSync(folder) || !statSync(folder).isDirectory()) throw new Error('اختار فولدر موجود للمزامنة.');
    if (String(password ?? '').length < 8) throw new Error('كلمة سر المزامنة 8 حروف على الأقل.');
    const file = join(folder, FILE);
    let added = 0;
    if (existsSync(file)) {
      const box = readFileSync(file);
      const d = createDecipheriv('aes-256-gcm', scryptSync(password, box.subarray(0, 16), 32), box.subarray(16, 28));
      d.setAuthTag(box.subarray(-16));
      let text;
      try { text = Buffer.concat([d.update(box.subarray(28, -16)), d.final()]); } catch { throw new Error('كلمة سر المزامنة غلط.'); }
      added = merge(JSON.parse(text.toString('utf8')));
    }
    const salt = randomBytes(16); const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', scryptSync(password, salt, 32), iv);
    const body = Buffer.concat([c.update(JSON.stringify(exportRows()), 'utf8'), c.final()]);
    writeFileSync(`${file}.tmp`, Buffer.concat([salt, iv, body, c.getAuthTag()]));
    renameSync(`${file}.tmp`, file);
    store.setSetting('syncDir', folder);
    store.audit('synced', { added }); changed();
    return { added };
  }

  return { run, merge, exportRows };
}
