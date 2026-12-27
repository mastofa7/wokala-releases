// قوايم المتابعة: جداول إنت بتعرّف أعمدتها (عملاء، مشاريع، وظايف، كتب، فواتير...)، محلية بالكامل.
import { now } from './db.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS boards (id INTEGER PRIMARY KEY, name TEXT NOT NULL, fields TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS records (id INTEGER PRIMARY KEY, board_id INTEGER NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
`;
export const FIELD_TYPES = ['text', 'number', 'date', 'status'];
const STATUSES = 'جديد،شغال،مستني،خلص';
const f = (spec) => spec.split('|').map((s) => { const [name, type = 'text', options] = s.split(':'); return { name, type, ...(type === 'status' ? { options: (options ?? STATUSES).split('،') } : {}) }; });

// صفوف المراجعين فيها مختلفين.
export const conflicts = (board) => {
  const [a, b] = ['قرار المراجع الأول', 'قرار المراجع التاني'];
  if (![a, b].every((n) => board.fields.some((c) => c.name === n))) return [];
  return board.rows.filter((r) => r[a] && r[b] && r[a] !== r[b]);
};
export const PRESETS = [
  { id: 'tasks', name: 'مشاريع ومهام', fields: f('المهمة|المشروع|المسؤول|الموعد:date|الحالة:status') },
  { id: 'team', name: 'متابعة مهام فريق', fields: f('المهمة|المسؤول|الأولوية:status:عادية،مهمة،عاجلة|الموعد:date|آخر متابعة:date|ملاحظات|الحالة:status') },
  { id: 'clients', name: 'عملاء ومتابعة', fields: f('الاسم|التليفون|آخر تواصل:date|المتوقع:number|المرحلة:status:مهتم،عرض،تفاوض،تم،راح') },
  { id: 'hiring', name: 'توظيف: متقدمين', fields: f('الاسم|الوظيفة|التليفون|الخبرة|تقييم الفرز:number|موعد المقابلة:date|ملاحظات|الحالة:status:وصل،مفروز،مقابلة،مقبول،مرفوض') },
  { id: 'jobs', name: 'طلبات الشغل', fields: f('الجهة|الوظيفة|تاريخ التقديم:date|الرابط|الحالة:status:جهزت،قدمت،مقابلة،عرض،رفض') },
  { id: 'reading', name: 'قراءتي', fields: f('الكتاب|المؤلف|الصفحات:number|وصلت لصفحة:number|التقييم:number|الحالة:status:هقرا،بقرا،خلص') },
  { id: 'money', name: 'فواتير ومصروفات', fields: f('البند|التصنيف|المبلغ:number|التاريخ:date|النوع:status:مصروف،دخل') },
  { id: 'manuscripts', name: 'النسخ الخطية', fields: f('الرمز|المكتبة|رقم الحفظ|الناسخ|تاريخ النسخ|الأوراق:number|الحالة:status:مطلوبة،وصلت،اتقابلت') },
  { id: 'family', name: 'شجرة العيلة', fields: f('الاسم|الأب|الأم|سنة الميلاد:number|ملاحظات') },
  { id: 'vocab', name: 'مفردات للمذاكرة', fields: f('الكلمة|المعنى|المثال|المراجعة:date|الحالة:status:جديد،بذاكرها،حفظتها') },
  { id: 'quran', name: 'مراجعة الحفظ', fields: f('السورة أو المتن|من|إلى|آخر مراجعة:date|المراجعة الجاية:date|الأخطاء:number|الحالة:status:جديد،بيتراجع،متقن') },
  { id: 'content', name: 'خطة المحتوى', fields: f('الفكرة|المنصة|تاريخ النشر:date|الحالة:status:فكرة،مسودة،جاهز،اتنشر') },
];

export function createRecords(store, changed = () => {}) {
  store.exec(SCHEMA);
  const board = (id) => {
    const b = store.get('SELECT * FROM boards WHERE id=?', Number(id));
    if (!b) throw new Error('القايمة مش موجودة.');
    return { ...b, fields: JSON.parse(b.fields) };
  };
  const clean = (fields, data = {}) => Object.fromEntries(fields.map((field) => {
    let v = String(data[field.name] ?? '').trim().slice(0, 2000);
    if (v && field.type === 'number' && !Number.isFinite(Number(v))) throw new Error(`«${field.name}» لازم رقم.`);
    if (v && field.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`«${field.name}» لازم تاريخ.`);
    if (field.type === 'status' && !field.options.includes(v)) v = field.options[0];
    return [field.name, v];
  }));
  const rows = (id) => store.all('SELECT * FROM records WHERE board_id=? ORDER BY id DESC LIMIT 2000', Number(id)).map((r) => ({ id: r.id, ...JSON.parse(r.data) }));

  return {
    rows,
    list: () => store.all('SELECT * FROM boards ORDER BY id').map((b) => ({ id: b.id, name: b.name, fields: JSON.parse(b.fields), rows: rows(b.id) })),
    create({ preset, name, columns }) {
      const p = PRESETS.find((x) => x.id === preset);
      const fields = p ? p.fields : f(String(columns ?? '').split(/[،,\n]/).map((s) => s.trim().replace(/[|:]/g, ' ')).filter(Boolean).slice(0, 12).map((s) => (s === 'الحالة' ? 'الحالة:status' : s)).join('|') || ':');
      const title = String(name || p?.name || '').trim().slice(0, 60);
      if (!title || !fields.length || !fields[0].name) throw new Error('اكتب اسم القايمة وأعمدتها.');
      const { lastInsertRowid } = store.run('INSERT INTO boards(name,fields,created_at) VALUES(?,?,?)', title, JSON.stringify(fields), now());
      changed();
      return Number(lastInsertRowid);
    },
    drop(id) { board(id); store.run('DELETE FROM records WHERE board_id=?', Number(id)); store.run('DELETE FROM boards WHERE id=?', Number(id)); store.audit('board_removed', { board: Number(id) }); changed(); },
    save({ boardId, id, data }) {
      const b = board(boardId);
      const old = id && store.get('SELECT data FROM records WHERE id=? AND board_id=?', Number(id), b.id);
      const value = JSON.stringify(clean(b.fields, { ...(old ? JSON.parse(old.data) : {}), ...data }));
      if (old) store.run('UPDATE records SET data=?, updated_at=? WHERE id=?', value, now(), Number(id));
      else {
        if (!Object.values(JSON.parse(value)).some((v, i) => v && b.fields[i].type !== 'status')) throw new Error('السطر فاضي.');
        store.run('INSERT INTO records(board_id,data,created_at,updated_at) VALUES(?,?,?,?)', b.id, value, now(), now());
      }
      changed();
    },
    removeRow(id) { store.run('DELETE FROM records WHERE id=?', Number(id)); changed(); },
    // CSV بعلامة BOM عشان Excel يقرا العربي، ومن غير صيغ تتنفذ.
    csv(id) {
      const b = board(id);
      const cell = (v) => { const s = String(v ?? ''); return `"${(/^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`; };
      return `\ufeff${[b.fields.map((x) => cell(x.name)).join(','), ...rows(id).reverse().map((r) => b.fields.map((x) => cell(r[x.name])).join(','))].join('\r\n')}\r\n`;
    },
    importCsv(id, table) {
      const b = board(id);
      const [head, ...body] = table;
      const map = (head ?? []).map((h) => b.fields.find((x) => x.name === String(h).replace(/^\ufeff/, '').trim())?.name);
      if (!map.some(Boolean)) throw new Error(`أعمدة الملف مش مطابقة. المطلوب: ${b.fields.map((x) => x.name).join('، ')}`);
      let added = 0;
      for (const row of body.slice(0, 2000)) {
        const data = Object.fromEntries(map.map((name, i) => [name, row[i]]).filter(([name]) => name));
        try { this.save({ boardId: id, data }); added++; } catch { /* سطر فاضي أو قيمة غلط */ }
      }
      return { added };
    },
    // نص القايمة للوكيل، كبيانات للقراءة.
    asText(id) {
      const b = board(id);
      return { name: b.name, text: [b.fields.map((x) => x.name).join(' | '), ...rows(id).slice(0, 300).map((r) => b.fields.map((x) => r[x.name]).join(' | '))].join('\n') };
    },
  };
}
