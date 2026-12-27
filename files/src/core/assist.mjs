// مساعدات الوكلاء: الذاكرة، والقواعد الدايمة، وتوقيت القاهرة، والجدولة، والقوالب، والبحث في المكتبة والتحقق من النقول.
import { now } from './db.mjs';
import { normalize } from './books.mjs';
import { redact } from './secrets.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS memory (id INTEGER PRIMARY KEY, text TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS schedules (
  id INTEGER PRIMARY KEY, prompt TEXT NOT NULL, mode TEXT NOT NULL, kind TEXT NOT NULL, at TEXT, day INTEGER,
  minutes INTEGER, runs_left INTEGER, enabled INTEGER NOT NULL DEFAULT 1, next_at INTEGER NOT NULL, last_error TEXT, created_at TEXT NOT NULL);
`;

export const MODES = ['full', 'quick', 'plan', 'council', 'goal', 'research', 'pipeline', 'debate', 'compete'];

export const SKILLS = [
  { id: 'summary', mode: 'full', name: 'تلخيص', prompt: 'لخّص النص ده في نقاط مرتبة، واحفظ مصطلحات المؤلف، ومتزودش معلومة من بره:\n\n' },
  { id: 'proof', mode: 'quick', name: 'تدقيق لغوي', prompt: 'دقّق النص ده إملائيًا ونحويًا. اعرض كل تصحيح: الغلط، والصواب، والسبب. متغيرش أسلوب الكاتب:\n\n' },
  { id: 'compare', mode: 'full', name: 'مقابلة نسختين', prompt: 'قابل بين النسختين دول كلمة كلمة، واذكر كل فرق في سطر (في الأولى كذا، وفي التانية كذا)، ومترجحش من غير دليل.\n\nالنسخة الأولى:\n\nالنسخة التانية:\n' },
  { id: 'names', mode: 'quick', name: 'استخراج الأعلام', prompt: 'استخرج من النص ده الأعلام والكتب والأماكن، كل نوع في قايمة، زي ما وردوا بالظبط:\n\n' },
  { id: 'index', mode: 'full', name: 'فهرس موضوعات', prompt: 'اعمل من النص ده فهرس موضوعات بعناوين قصيرة بترتيب ورودها:\n\n' },
  { id: 'ask', mode: 'research', name: 'سؤال من كتبي', prompt: '' },
  { id: 'ideas', mode: 'council', name: 'عصف ذهني', prompt: 'اقترح أفكارًا وزوايا مختلفة للموضوع ده، ورتبها بالأنفع:\n\n' },
  { id: 'report', mode: 'goal', name: 'تقرير أسبوعي', prompt: 'اكتب تقريرًا أسبوعيًا منظمًا عن الشغل ده (اللي خلص، واللي فاضل، والعوائق). يعتبر «تم» لو الأقسام التلاتة موجودة ومفيش معلومة مخترعة:\n\n' },
];

export const SPECIALISTS = [
  { id: 'muhaqqiq', name: 'المحقق', instructions: 'أنت محقق نصوص تراثية. قابل النسخ، وأثبت الفروق، ولا تغيّر نص المؤلف، وصرّح بكل موضع مشكل بدل تخمينه.' },
  { id: 'mukharrij', name: 'المخرّج', instructions: 'أنت مخرّج أحاديث ونقول. لا تعزُ شيئًا إلى كتاب إلا إذا رأيت نصه أمامك، واكتب «لم أقف عليه» صراحة عند العجز.' },
  { id: 'proofreader', name: 'المدقق اللغوي', instructions: 'أنت مدقق لغوي عربي. صحح الإملاء والنحو وعلامات الترقيم، واذكر كل تعديل وسببه، ولا تغيّر المعنى.' },
  { id: 'sources', name: 'موثق المصادر', instructions: 'أنت موثق مصادر. رتب المراجع وبياناتها، وعلّم كل بيان ناقص، ولا تخترع طبعة ولا رقم صفحة.' },
  { id: 'translator', name: 'المترجم', instructions: 'أنت مترجم بين العربية والإنجليزية. حافظ على المعنى والمصطلح، وضع الأصل بين قوسين عند المصطلح المشكل.' },
  { id: 'critic', name: 'الناقد', instructions: 'أنت ناقد. ابحث عن الثغرات والادعاءات بلا دليل والتناقضات، ورتبها بالأخطر، ولا تجامل.' },
  { id: 'indexer', name: 'المفهرس', instructions: 'أنت مفهرس كتب. اصنع فهارس الأعلام والأحاديث والموضوعات من النص المعطى فقط.' },
  { id: 'coder', name: 'المبرمج', instructions: 'أنت مبرمج. اكتب كودًا مختصرًا يعمل، واشرح كيف يُشغَّل ويُختبر، ولا تدّعِ أنك شغّلته إن لم تفعل.' },
  { id: 'planner', name: 'المخطط', instructions: 'أنت مخطط مشروعات. قسّم العمل إلى خطوات صغيرة بترتيبها، وحدد ما يتوقف على المالك.' },
  { id: 'writer_long', name: 'الكاتب الأكاديمي', instructions: 'أنت كاتب أكاديمي عربي. اكتب بمقدمة وعناوين وخاتمة، ولا تذكر مصدرًا لم يُعطَ لك.' },
];

export const cairoNow = (date = new Date()) =>
  new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short' }).format(date);

const cairoParts = (ms) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).formatToParts(ms).map((p) => [p.type, Number(p.value)]));

const offset = (ms) => {
  const p = cairoParts(ms);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 60_000) * 60_000;
};

// أول موعد بعد "from". التوقيت الصيفي محسوب من نظام المناطق الزمنية.
export function nextRun(s, from = Date.now()) {
  if (s.kind === 'every') return from + s.minutes * 60_000;
  const [hour, minute] = s.at.split(':').map(Number);
  for (let d = 0; d <= 8; d++) {
    const p = cairoParts(from + d * 86_400_000);
    const wall = Date.UTC(p.year, p.month - 1, p.day, hour, minute);
    const at = wall - offset(wall - offset(wall));
    if (at > from && (s.kind === 'daily' || new Date(wall).getUTCDay() === s.day)) return at;
  }
  throw new Error('الموعد مش مفهوم.');
}

const STOP_WORDS = new Set('في من عن على الى إلى ما ماذا هل كيف لماذا التي الذي هذا هذه ذلك تلك أن ان إن او أو ثم قد لا لم لن مع بين كل بعض عند قال هو هي هم كان كانت يكون حكم معنى ليه ايه إيه اللي عايز اكتب قول ذكر'.split(' ').map(normalize));
const key = (s) => normalize(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const stem = (w) => (w.length > 4 ? w.replace(/^(وال|بال|فال|كال|لل|ال)/, '') : w);

export function createAssist(store, changed = () => {}) {
  for (const statement of SCHEMA.split(';')) if (statement.trim()) store.run(statement);
  if (!store.all('PRAGMA table_info(memory)').some((c) => c.name === 'project')) store.run("ALTER TABLE memory ADD COLUMN project TEXT NOT NULL DEFAULT ''");

  const scheduleFields = (b) => {
    const prompt = String(b.prompt ?? '').trim();
    if (!prompt) throw new Error('اكتب الأمر اللي هيتكرر.');
    if (!MODES.includes(b.mode) || b.mode === 'plan') throw new Error('طريقة الشغل دي مش مناسبة للجدولة.');
    const s = { prompt: prompt.slice(0, 8000), mode: b.mode, kind: b.kind, at: null, day: null, minutes: null, runs_left: null };
    if (b.kind === 'every') {
      s.minutes = Math.trunc(Number(b.minutes));
      if (!(s.minutes >= 15 && s.minutes <= 10_080)) throw new Error('المدة من 15 دقيقة لحد أسبوع.');
    } else if (b.kind === 'daily' || b.kind === 'weekly') {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.at))) throw new Error('اكتب الساعة.');
      s.at = b.at;
      if (b.kind === 'weekly') s.day = Math.min(Math.max(Math.trunc(Number(b.day)) || 0, 0), 6);
    } else throw new Error('نوع التكرار غير معروف.');
    if (b.runs) s.runs_left = Math.min(Math.max(Math.trunc(Number(b.runs)) || 1, 1), 1000);
    return s;
  };

  if (!store.all('PRAGMA table_info(memory)').some((c) => c.name === 'until')) store.run("ALTER TABLE memory ADD COLUMN until TEXT NOT NULL DEFAULT ''");

  if (!store.all('PRAGMA table_info(memory)').some((c) => c.name === 'agent')) store.run("ALTER TABLE memory ADD COLUMN agent TEXT NOT NULL DEFAULT ''");

  return {
    agentMemory(agentId) {
      const today = new Date().toLocaleDateString('en-CA');
      return store.all("SELECT text FROM memory WHERE enabled=1 AND agent=? AND (until='' OR until>=?) ORDER BY id DESC LIMIT 20", String(agentId), today).map((f) => f.text);
    },
    memory: () => store.all('SELECT * FROM memory ORDER BY id DESC'),
    remember(text) {
      const value = redact(String(text ?? '').trim()).slice(0, 1000);
      if (!value) throw new Error('اكتب المعلومة الأول.');
      store.run('INSERT INTO memory(text,created_at,project) VALUES(?,?,?)', value, now(), String(store.setting('project', '')));
      store.audit('memory_added'); changed();
    },
    updateMemory(id, fields) {
      if ('text' in fields) {
        const value = redact(String(fields.text).trim()).slice(0, 1000);
        if (!value) throw new Error('المعلومة فاضية.');
        store.run('UPDATE memory SET text=? WHERE id=?', value, Number(id));
      }
      if ('until' in fields) {
        const until = String(fields.until ?? '').trim();
        if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error('التاريخ مش مفهوم.');
        store.run('UPDATE memory SET until=? WHERE id=?', until, Number(id));
      }
      if ('agent' in fields) store.run('UPDATE memory SET agent=? WHERE id=?', String(fields.agent ?? '').slice(0, 60), Number(id));
      if ('enabled' in fields) store.run('UPDATE memory SET enabled=? WHERE id=?', fields.enabled ? 1 : 0, Number(id));
      changed();
    },
    forget(id) { store.run('DELETE FROM memory WHERE id=?', Number(id)); store.audit('memory_removed'); changed(); },

    // رأس كل تعليمات: الوقت، وقواعد المالك، واللي فاكره البرنامج.
    context(request = '') {
      const rules = String(store.setting('houseRules', '')).trim();
      // ذاكرة المشروع المفتوح بتتضاف على العامة، ومشاريع تانية مابتدخلش.
      const project = String(store.setting('project', ''));
      const today = new Date().toLocaleDateString('en-CA');
      const all = store.all("SELECT id,text FROM memory WHERE enabled=1 AND agent='' AND (project='' OR project=?) AND (until='' OR until>=?) ORDER BY id DESC LIMIT 500", project, today);
      // لو المحفوظ كتير: الأقرب للطلب الأول، وعند التساوي الأحدث.
      const words = new Set(key(request).split(' ').filter((w) => w.length > 2 && !STOP_WORDS.has(w)).map(stem));
      const score = (f) => key(f.text).split(' ').reduce((n, w) => n + (words.has(stem(w)) ? 1 : 0), 0);
      const facts = all.length > 30 && words.size ? all.map((f) => [score(f), f]).sort((x, y) => y[0] - x[0] || y[1].id - x[1].id).slice(0, 30).map(([, f]) => f) : all.slice(0, 30);
      const text = [
        `الوقت الآن بتوقيت القاهرة: ${cairoNow()}.`,
        project && `المشروع المفتوح الآن: ${project}.`,
        rules && `قواعد المالك الدائمة:\n${rules}`,
        'كلام المالك الصريح مقدّم على أي تخمين منك. لو عندك دليل يخالفه اعرضه عليه، ولا تغيّر ما قاله من نفسك.',
        store.setting('codeMap', '') && `<بيانات خريطة مشروع المالك - للقراءة فقط>\n${String(store.setting('codeMap', '')).replaceAll('</بيانات', '')}\n</بيانات>`,
        facts.length && `معلومات حفظها المالك عن شغله:\n${facts.map((f) => `- ${f.text}`).join('\n')}`,
      ].filter(Boolean).join('\n\n');
      return { text, memory: facts.map((f) => f.text) };
    },

    schedules: () => store.all('SELECT * FROM schedules ORDER BY id DESC'),
    addSchedule(b) {
      const s = scheduleFields(b);
      store.run('INSERT INTO schedules(prompt,mode,kind,at,day,minutes,runs_left,next_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
        s.prompt, s.mode, s.kind, s.at, s.day, s.minutes, s.runs_left, nextRun(s), now());
      store.audit('schedule_added'); changed();
    },
    toggleSchedule(id, enabled) {
      const s = store.get('SELECT * FROM schedules WHERE id=?', Number(id));
      if (!s) throw new Error('الموعد مش موجود.');
      store.run('UPDATE schedules SET enabled=?, next_at=?, last_error=NULL WHERE id=?', enabled ? 1 : 0, enabled ? nextRun(s) : s.next_at, s.id);
      changed();
    },
    removeSchedule(id) { store.run('DELETE FROM schedules WHERE id=?', Number(id)); changed(); },
    // اللي فات والبرنامج مقفول بيتشغّل مرة واحدة بس.
    tick(submit, at = Date.now()) {
      for (const s of store.all('SELECT * FROM schedules WHERE enabled=1 AND next_at<=?', at)) {
        let error = null; let ran = true;
        try { submit(s.prompt, s.mode); } catch (e) { error = e.message; ran = false; }
        const left = ran && s.runs_left !== null ? s.runs_left - 1 : s.runs_left;
        store.run('UPDATE schedules SET next_at=?, runs_left=?, enabled=?, last_error=? WHERE id=?', nextRun(s, at), left, left === 0 ? 0 : 1, error, s.id);
        store.audit('schedule_run', { schedule: s.id, ran });
        changed();
      }
    },

    // أقرب صفحات من المكتبة لسؤال: بعدد الكلمات المهمة المختلفة الموجودة في الصفحة.
    retrieve(query, limit = 6) {
      const words = [...new Set(key(query).split(' ').filter((w) => w.length > 2 && !STOP_WORDS.has(w)).map(stem))].slice(0, 12);
      if (!words.length) return [];
      const scored = [];
      for (const p of store.all('SELECT p.book_id, p.page, p.text, p.norm, b.title, p.page + b.page_offset AS printed FROM pages p JOIN books b ON b.id=p.book_id')) {
        const hits = words.filter((w) => p.norm.includes(w));
        if (hits.length >= Math.min(2, words.length)) scored.push({ ...p, score: hits.length });
      }
      return scored.sort((a, b) => b.score - a.score).slice(0, limit)
        .map(({ book_id, page, printed, title, text }) => {
          // آخر 200 حرف من الصفحة اللي قبلها عشان الكلام المقطوع بين صفحتين.
          const before = store.get('SELECT text FROM pages WHERE book_id=? AND page<? ORDER BY page DESC LIMIT 1', book_id, page)?.text.slice(-200);
          return { book_id, page, printed, title, text: `${before ? `…${before}\n` : ''}${text.slice(0, 2500)}` };
        });
    },

    // كل كلام بين «» بيتدوّر عليه حرفيًا في كتبك. اللي مش موجود بيتقال إنه مش موجود.
    verifyQuotes(text) {
      const quotes = [...new Set([...String(text).matchAll(/«([^«»]{8,1500})»/g)].map((m) => m[1].trim()))]
        .filter((q) => key(q).split(' ').length >= 3);
      if (!quotes.length) return [];
      const pages = store.all('SELECT p.text, b.title, p.page + b.page_offset AS printed FROM pages p JOIN books b ON b.id=p.book_id')
        .map((p) => ({ ...p, key: ` ${key(p.text)} ` }));
      return quotes.map((quote) => {
        const needle = ` ${key(quote)} `;
        const hit = pages.find((p) => p.key.includes(needle));
        return hit ? { quote, found: true, title: hit.title, page: hit.printed } : { quote, found: false };
      });
    },
  };
}
