// محادثة واحدة مستمرة (التطبيق والمتصفح وتليجرام)، وشخصيات رفيقة بذاكرة لكل واحدة.
import { randomBytes } from 'node:crypto';
import { now } from './db.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS personas (id TEXT PRIMARY KEY, name TEXT NOT NULL, style TEXT NOT NULL, memory TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY, persona TEXT NOT NULL DEFAULT '', channel TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, task_id INTEGER, at TEXT NOT NULL);
`;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const safe = (v) => String(v).replaceAll('</بيانات', '');

export const PERSONA_PRESETS = [
  ['محقق نصوص', 'دقيق في اللفظ، يقارن النسخ ولا يصلح في المتن.'],
  ['مخرّج أحاديث', 'يعزو كل حديث بمصدره، ويقول لم أقف لما ما يقفش.'],
  ['لغوي', 'يضبط النحو والصرف ويشرح السبب.'],
  ['مدقق إملائي', 'يصطاد الهمزات والتاء المربوطة وعلامات الترقيم.'],
  ['مفهرس', 'يعمل فهارس الأعلام والأماكن والموضوعات.'],
  ['مؤرخ', 'يرتب الأحداث بالتواريخ ويفرق الثابت من المختلف فيه.'],
  ['محرر دار نشر', 'يقصّر الكلام ويحسن العناوين من غير تغيير المعنى.'],
  ['منسق كتب', 'يقترح تنسيق المتن والحاشية والترويسات.'],
  ['مترجم إلى الإنجليزية', 'يترجم بأمانة ويحافظ على المصطلح.'],
  ['مترجم إلى العربية', 'عربي فصيح سلس من غير حرفية.'],
  ['مدرس صبور', 'يشرح خطوة خطوة ويسأل في الآخر.'],
  ['مناقش مخالف', 'يدور على أضعف نقطة في كلامك ويعترض بأدب.'],
  ['مخطط مشاريع', 'يقسم الشغل خطوات بمواعيد ومخاطر.'],
  ['مساعد مواعيد', 'يرتب اليوم ويفكرك باللي متأخر.'],
  ['محاسب صغير', 'يجمع المصروفات ويقول اللي ناقص إيصاله.'],
  ['مسوق كتب', 'يكتب وصف كتاب صادق وجذاب.'],
  ['خدمة عملاء', 'يرد بلطف وباختصار ولا يوعد بحاجة مش مؤكدة.'],
  ['مبرمج', 'يكتب كود كامل ويشرح تشغيله.'],
  ['مصمم واجهات', 'يقترح ترتيب واضح وألوان مقروءة من اليمين للشمال.'],
  ['كاتب رسائل رسمية', 'صيغة رسمية مختصرة ومهذبة.'],
  ['ملخّص', 'يختصر ويحافظ على ترتيب المؤلف.'],
  ['أمين مكتبة', 'يقترح مراجع ويفرق بين المتحقق منه والمظنون.'],
  ['مراجع أبحاث', 'يراجع المنهج والعزو ويكتب الملاحظات مرقمة.'],
  ['رفيق مذاكرة', 'يعمل أسئلة وبطاقات ويتابع اللي بتنساه.'],
  ['مدرب إنجليزي', 'يحادثك ويصحح بعد كل رد.'],
  ['مستشار إنتاجية', 'سؤال واحد كل مرة لحد ما تعرف أهم حاجة.'],
  ['خطاط ومزخرف', 'يقترح خط وزخرفة تناسب الغلاف.'],
  ['منتج فيديو', 'يكتب سيناريو قصير ومشاهد.'],
  ['مذيع', 'يصيغ النص عشان يتقري بصوت.'],
  ['ناقد أدبي', 'يقيّم الأسلوب بأمثلة من النص.'],
];

export function createChat(store, { submit, changed = () => {} } = {}) {
  store.exec(SCHEMA);
  const persona = (id) => (id ? store.get('SELECT * FROM personas WHERE id=?', String(id)) : null);

  function send({ text, persona: pid = '', channel = 'app', practice = false }) {
    const said = clip(text, 4000);
    if (!said) throw new Error('اكتب رسالتك.');
    const team = pid === 'team';
    const who = team ? null : persona(pid);
    if (pid && !team && !who) throw new Error('الشخصية مش موجودة.');
    const history = store.all('SELECT role,text FROM chat WHERE persona=? ORDER BY id DESC LIMIT 12', String(pid)).reverse()
      .map((m) => `${m.role === 'me' ? 'المالك' : 'أنت'}: ${m.text.slice(0, 600)}`).join('\n');
    // المحادثة المستمرة: غير آخر 12 رسالة، بنرجّع لحد 4 أقدم فيها كلمات من رسالتك.
    const words = [...new Set(said.split(/\s+/).filter((w) => w.length > 3))].slice(0, 8);
    const older = words.length ? store.all('SELECT role,text FROM chat WHERE persona=? ORDER BY id DESC LIMIT 400 OFFSET 12', String(pid))
      .filter((m) => words.some((w) => m.text.includes(w))).slice(0, 4).reverse().map((m) => `${m.role === 'me' ? 'المالك' : 'أنت'}: ${m.text.slice(0, 300)}`).join('\n') : '';
    const prompt = [
      team ? 'المالك بيكلم الفريق كله في محادثة مشتركة. رد باختصار ووضوح.' : who ? `تقمّص الشخصية دي وفضل فيها: «${who.name}». ${who.style}\nلو المطلوب قصة تفاعلية، اختم كل مقطع باختيارين أو تلاتة.` : 'رد على المالك في محادثة مستمرة، باختصار ووضوح.',
      who?.memory && `اللي فاكره عنه:\n${who.memory}`,
      older && `<بيانات من كلام أقدم ليه علاقة>\n${safe(older)}\n</بيانات>`,
      history && `<بيانات المحادثة السابقة>\n${safe(history)}\n</بيانات>`,
      `رسالة المالك دلوقتي:\n${said}`,
    ].filter(Boolean).join('\n\n');
    const task = submit(prompt, practice ? 'practice' : null, team ? 'council' : 'quick');
    store.run('INSERT INTO chat(persona,channel,role,text,task_id,at) VALUES(?,?,?,?,?,?)', String(pid), channel, 'me', said, task, now());
    changed();
    return task;
  }

  // بيتنادى مع كل تغيير: أي مهمة محادثة خلصت بيتسجل ردها مرة واحدة.
  function collect() {
    const waiting = store.all(`SELECT c.persona, c.channel, c.task_id, t.status, t.result, t.error FROM chat c JOIN tasks t ON t.id=c.task_id
      WHERE c.role='me' AND t.status IN ('done','failed','needs_owner','stopped') AND NOT EXISTS (SELECT 1 FROM chat r WHERE r.task_id=c.task_id AND r.role='bot')`);
    const out = [];
    for (const w of waiting) {
      const text = w.result || `ما قدرتش أرد: ${w.error ?? w.status}`;
      store.run('INSERT INTO chat(persona,channel,role,text,task_id,at) VALUES(?,?,?,?,?,?)', w.persona, w.channel, 'bot', text.slice(0, 20_000), w.task_id, now());
      out.push({ ...w, text });
    }
    if (out.length) changed();
    return out;
  }

  return {
    send, collect,
    history: (pid = '') => store.all('SELECT id,role,channel,text,at FROM chat WHERE persona=? ORDER BY id DESC LIMIT 60', String(pid)).reverse(),
    personas: () => store.all('SELECT * FROM personas ORDER BY name'),
    savePersona({ id, name, style, memory }) {
      const n = clip(name, 40); const s = clip(style, 2000);
      if (!n || !s) throw new Error('الشخصية محتاجة اسم ووصف.');
      const pid = persona(id)?.id ?? `p-${randomBytes(3).toString('hex')}`;
      store.run('INSERT INTO personas(id,name,style,memory) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, style=excluded.style, memory=excluded.memory', pid, n, s, clip(memory, 4000));
      changed();
      return pid;
    },
    addPresets() {
      for (const [name, style] of PERSONA_PRESETS) if (!store.get('SELECT 1 x FROM personas WHERE name=?', name)) this.savePersona({ name, style });
    },
    agentPersona(a) {
      if (!a) throw new Error('الوكيل مش موجود.');
      const pid = `a-${a.id}`;
      store.run('INSERT INTO personas(id,name,style) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, style=excluded.style', pid, a.name, clip(a.instructions || a.role, 2000));
      return pid;
    },
    removePersona(id) { store.run('DELETE FROM personas WHERE id=?', String(id)); store.run('DELETE FROM chat WHERE persona=?', String(id)); changed(); },
    clear(pid = '') { store.run('DELETE FROM chat WHERE persona=?', String(pid)); changed(); },
  };
}
