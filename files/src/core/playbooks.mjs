// الوصفات: خطوات ثابتة بتتنفذ ورا بعض، كل خطوة ممكن يبقى ليها شرط نجاح بيفحصه المراجع، ووقفة لموافقتك.
import { now } from './db.mjs';

const SCHEMA = 'CREATE TABLE IF NOT EXISTS playbooks (id INTEGER PRIMARY KEY, name TEXT NOT NULL, steps TEXT NOT NULL, created_at TEXT NOT NULL);';

// سطر لكل خطوة: «العامل: المطلوب => شرط النجاح». وسطر «وقفة» يعني استنى موافقتي قبل اللي بعده،
// و«لو (كلمة)» في أول السطر يعني نفّذ الخطوة لو ناتج اللي قبلها فيه الكلمة.
export function parseSteps(text, agents) {
  const steps = [];
  let pause = false;
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line === 'وقفة') { pause = true; continue; }
    const [whole, ...checks] = line.split('=>');
    // «لو (كلمة) الكاتب: …» خطوة بشرط.
    const cond = whole.match(/^لو\s*\(([^)]{1,60})\)\s*(.+)$/);
    const body = cond ? cond[2] : whole;
    const match = body.match(/^([^:：]{1,40})[:：]\s*(.+)$/);
    const who = match && agents.find((a) => a.role === 'worker' && (a.name === match[1].trim() || a.id === match[1].trim()));
    steps.push({ agent: who?.id ?? null, instruction: (who ? match[2] : body).trim().slice(0, 2000), check: checks.join('=>').trim().slice(0, 500), pause, ...(cond && { when: cond[1].trim() }) });
    pause = false;
  }
  if (!steps.length) throw new Error('اكتب خطوة واحدة على الأقل.');
  if (steps.length > 12) throw new Error('أقصى حاجة 12 خطوة.');
  return steps;
}

export const PLAYBOOK_PRESETS = [
  { name: 'بحث متعدد الزوايا', steps: 'الباحث: قسّم السؤال لأربع زوايا مختلفة واكتب لكل زاوية ما يُبحث عنه => أربع زوايا من غير تكرار\nالباحث: ابحث كل زاوية على حدة، وكل ادعاء معه مصدره ورابطه أو علامة أنه غير متحقق => لا ادعاء من غير مصدر أو علامة\nالباحث: ابحث عما يخالف النتائج التي جمعتها => اعتراض واحد على الأقل أو تصريح بأنه لم يوجد\nالكاتب: اكتب التقرير بالزوايا، وآخره مواضع الخلاف وما لم يثبت => لا يوجد مصدر لم يظهر في المادة' },
  { name: 'شركة برمجيات من سطر', steps: 'الكاتب: اكتب كمدير منتج متطلبات مختصرة للطلب => المتطلبات مرقمة وقابلة للاختبار\nالباحث: اقترح كمعماري تصميمًا بسيطًا يحقق المتطلبات => كل متطلب له مكان في التصميم\nوقفة\nالكاتب: اكتب كمهندس الكود كاملًا حسب التصميم => الكود كامل من غير أجزاء محذوفة\nالباحث: راجع كمختبر واكتب حالات اختبار وطريقة التشغيل => كل متطلب له حالة اختبار' },
  { name: 'بحث علمي', steps: 'الباحث: حدد أسئلة البحث ومحاوره => الأسئلة محددة وقابلة للإجابة\nالباحث: اجمع المادة وافصل المتحقق عن المستنتج => كل ادعاء معه مصدره أو علامة أنه غير متحقق\nوقفة\nالكاتب: اكتب البحث بمقدمة وعناوين وخاتمة => لا يوجد مصدر لم يظهر في المادة' },
  { name: 'تحقيق فقرة', steps: 'الكاتب: اضبط النص وعلامات ترقيمه من غير تغيير ألفاظه => الألفاظ مطابقة للأصل\nالباحث: استخرج الأعلام والنقول ومواضع الإشكال => كل موضع مشكل مذكور ولم يُخمَّن\nالكاتب: اكتب حواشي مقترحة وعلّم ما يحتاج مصدرًا => لا عزو إلى كتاب لم يُعرض نصه' },
];

export function createPlaybooks(store, changed = () => {}) {
  store.exec(SCHEMA);
  return {
    list: () => store.all('SELECT * FROM playbooks ORDER BY id'),
    get(id) {
      const p = store.get('SELECT * FROM playbooks WHERE id=?', Number(id));
      if (!p) throw new Error('الوصفة مش موجودة.');
      return p;
    },
    save({ id, name, steps }) {
      const title = String(name ?? '').trim().slice(0, 60);
      if (!title) throw new Error('سمّي الوصفة.');
      parseSteps(steps, []);
      if (id) store.run('UPDATE playbooks SET name=?, steps=? WHERE id=?', title, String(steps).slice(0, 20_000), Number(id));
      else store.run('INSERT INTO playbooks(name,steps,created_at) VALUES(?,?,?)', title, String(steps).slice(0, 20_000), now());
      changed();
    },
    remove(id) { store.run('DELETE FROM playbooks WHERE id=?', Number(id)); changed(); },
  };
}
