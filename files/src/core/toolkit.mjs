// مكتبة الأوامر بإصداراتها، والمهارات (ملفات SKILL.md)، وموصلات MCP عن طريق HTTP (نداء يدوي منك بس).
import { injectionHints } from './guard.mjs';
import { now } from './db.mjs';
import { redact } from './secrets.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS prompts (id INTEGER PRIMARY KEY, title TEXT NOT NULL UNIQUE, category TEXT NOT NULL DEFAULT '', body TEXT NOT NULL, versions TEXT NOT NULL DEFAULT '[]', updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS skills (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL DEFAULT '', body TEXT NOT NULL, agents TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS connectors (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, url TEXT NOT NULL, tools TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL);
`;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);

export const STARTER_SKILLS = [
  '---\nname: توثيق النقول\ndescription: كل نقل معه مصدره وصفحته\n---\nكل نقل تذكره اكتب معه اسم الكتاب والمؤلف والجزء والصفحة. ما لم تقف عليه اكتب أمامه «غير متحقق»، ولا تنسب قولًا من الذاكرة.',
  '---\nname: الحفاظ على لفظ النص\ndescription: لا يغير لفظ المؤلف\n---\nعند التنسيق أو التدقيق لا تغير لفظ المؤلف. أي خطأ ظاهر تنبه عليه في حاشية ولا تصلحه في المتن.',
  '---\nname: تقرير مختصر\ndescription: الخلاصة أولًا ثم التفاصيل\n---\nابدأ بالخلاصة في سطرين، ثم النقاط مرقمة، وآخرها ما لم يتأكد وما يحتاج قرار المالك.',
  '---\nname: مراجعة قبل التسليم\ndescription: يراجع الناتج على الطلب بندا بندا\n---\nقبل ما تسلم، راجع كل بند في الطلب واكتب أمامه: تم أو لم يتم ولماذا. لا تقل تم لما لم تجربه.',
];

export const STARTER_PROMPTS = [
  ['كتابة', 'بريد رسمي', 'اكتب رسالة رسمية مهذبة ومختصرة بالعربية عن:\n'],
  ['كتابة', 'أعد الصياغة', 'أعد صياغة النص التالي بوضوح من غير تغيير معناه، واذكر أهم ما غيرت:\n'],
  ['بحث', 'أسئلة البحث', 'حدد أسئلة بحث دقيقة قابلة للإجابة حول:\n'],
  ['تحقيق', 'ضبط فقرة', 'اضبط ترقيم النص التالي وعلامته من غير تغيير لفظ، وعلّم كل موضع مشكل:\n'],
  ['تعلم', 'اشرح ببساطة', 'اشرح لمبتدئ خطوة خطوة بمثال، ثم اسألني سؤالين:\n'],
  ['تعلم', 'محادثة لغة', 'حادثني بالإنجليزية في الموضوع التالي، صحح خطأي بعد كل رد بالعربية، وسؤال واحد كل مرة:\n'],
  ['قرارات', 'وازن بين اختيارين', 'اعرض لكل اختيار مزاياه وعيوبه ومخاطره، ثم رأيك وسببه:\n'],
  ['حياة', 'ضغط ونوم', 'ساعدني أفكر بهدوء في التالي، واقترح خطوات بسيطة. لست بديلا عن مختص، ونبهني متى أطلبه:\n'],
  ['حياة', 'تنسيق ملابس', 'اقترح تنسيقين مما عندي حسب المناسبة والطقس. ملابسي والمناسبة:\n'],
  ['حياة', 'مشكلة نبات', 'من وصف الأعراض التالية، ما الأسباب المحتملة وكيف أتأكد من كل منها:\n'],
  ['مال', 'افهم سهما أو منتجا', 'اشرح لي ما يلي ومخاطره بلا توصية بشراء أو بيع، واذكر ما يجب أن أتحقق منه:\n'],
  ['تحقيق', 'خطة تحقيق مخطوط', 'اقترح خطة تحقيق مرتبة للمخطوط الموصوف، وما يلزم جمعه أولا:\n'],
  ['تحقيق', 'وصف نسخة خطية', 'رتب وصف النسخة الخطية من المعلومات التالية في بطاقة، ولا تكمل ناقصا من عندك:\n'],
  ['تحقيق', 'فروق النسخ', 'قارن النصين التاليين واجمع الفروق في قائمة، مع نوع كل فرق:\n'],
  ['تحقيق', 'حاشية ترجمة علم', 'اكتب مسودة حاشية ترجمة للعلم التالي مما أعطيك فقط، وعلّم ما يحتاج مصدرا:\n'],
  ['تحقيق', 'مواضع تحتاج تخريجا', 'استخرج من النص كل آية وحديث وأثر ونقل وشعر يحتاج عزوا:\n'],
  ['تحقيق', 'سقط وتصحيف', 'علّم المواضع المشكلة التي قد يكون فيها سقط أو تصحيف مع سبب الشك، من غير تغيير النص:\n'],
  ['تحقيق', 'منهج التحقيق', 'اكتب مسودة قسم منهج التحقيق من النقاط التالية:\n'],
  ['تحقيق', 'مقدمة محقق', 'اكتب هيكل مقدمة التحقيق لهذا الكتاب وما يلزم في كل باب:\n'],
  ['تحقيق', 'فهرس آيات', 'استخرج الآيات الواردة في النص مرتبة، ولا تخمن رقم آية غير متأكد منه:\n'],
  ['تحقيق', 'فهرس أشعار', 'استخرج الأبيات في جدول: الصدر والعجز والقائل إن ذكر:\n'],
  ['تحقيق', 'غريب الألفاظ', 'استخرج الألفاظ الغريبة واقترح ما يراجع لها من المعاجم:\n'],
  ['تحقيق', 'مسرد الاختصارات', 'اجمع رموز النسخ والاختصارات المستعملة في النص في مسرد:\n'],
  ['بحث', 'خلاصة دراسة', 'لخص الدراسة: السؤال، والمنهج، والنتائج، وحدودها:\n'],
  ['بحث', 'نقد حجة', 'حلل الحجة التالية: مقدماتها ونتيجتها ومواضع ضعفها وأقوى رد عليها:\n'],
  ['بحث', 'عنوان ومحاور', 'اقترح ثلاثة عناوين ومحاور لكل منها حول:\n'],
  ['بحث', 'مقارنة أقوال', 'رتب الأقوال التالية مع قائل كل قول ودليله كما ورد فقط:\n'],
  ['بحث', 'خط زمني', 'استخرج التواريخ والأحداث من النص ورتبها زمنيا:\n'],
  ['بحث', 'بطاقة كتاب', 'اعمل بطاقة للكتاب من المعلومات التالية، واكتب «غير معروف» لما ينقص:\n'],
  ['بحث', 'أسئلة المناقشة', 'توقع أسئلة لجنة المناقشة الصعبة على هذا البحث:\n'],
  ['كتابة', 'اختصر للنصف', 'اختصر النص إلى نصفه محافظا على المعاني والشواهد:\n'],
  ['كتابة', 'تدقيق إملائي', 'صحح الإملاء والنحو فقط، واذكر كل تصحيح:\n'],
  ['كتابة', 'عنوانة فقرات', 'ضع عنوانا جانبيا مناسبا لكل فقرة:\n'],
  ['كتابة', 'ترجمة للعربية', 'ترجم ترجمة أمينة سلسة، وأبق الأسماء والمصطلحات مع أصلها أول مرة:\n'],
  ['كتابة', 'ترجمة للإنجليزية', 'ترجم إلى إنجليزية أكاديمية واذكر مواضع التردد:\n'],
  ['كتابة', 'خطاب لناشر', 'اكتب خطابا لدار نشر أعرض فيه العمل التالي:\n'],
  ['كتابة', 'نبذة الغلاف', 'اكتب نبذة قصيرة لظهر الغلاف من غير مبالغة:\n'],
  ['كتابة', 'منشور للناس', 'حول الفكرة التالية لمنشور قصير واضح من غير زيادة معلومات:\n'],
  ['كتابة', 'محضر اجتماع', 'حول الملاحظات لمحضر: قرارات، ومسؤول، وموعد:\n'],
  ['كتابة', 'رد على اعتراض', 'اكتب ردا هادئا مختصرا على الاعتراض التالي:\n'],
  ['تعلم', 'بطاقات مراجعة', 'اعمل من النص عشر بطاقات سؤال وجواب:\n'],
  ['تعلم', 'خطة حفظ', 'ضع خطة حفظ ومراجعة موزعة على الأيام للمتن التالي:\n'],
  ['تعلم', 'امتحني', 'اسألني في الموضوع سؤالا سؤالا وصحح لي:\n'],
  ['تعلم', 'خريطة ذهنية', 'رتب الموضوع كشجرة بنقاط متداخلة:\n'],
  ['تعلم', 'تعريف المصطلحات', 'عرف مصطلحات النص تعريفا قصيرا ومثالا لكل:\n'],
  ['تعلم', 'درس في ربع ساعة', 'حضر لي درسا مدته ربع ساعة: مدخل وثلاث نقاط وخاتمة:\n'],
  ['يوم', 'ترتيب المهام', 'رتب المهام حسب الأهم والعاجل وقل ما يؤجل:\n'],
  ['يوم', 'تقسيم مشروع', 'قسم المشروع لخطوات صغيرة كل واحدة أقل من ساعة:\n'],
  ['يوم', 'مراجعة أسبوعي', 'من إنجازاتي التالية: ما تم وما تعثر وخطة الأسبوع:\n'],
  ['يوم', 'رسالة اعتذار عن موعد', 'اكتب اعتذارا قصيرا لطيفا عن:\n'],
  ['يوم', 'قائمة مشتريات', 'رتب المشتريات التالية حسب القسم:\n'],
  ['يوم', 'تحضير سفر', 'اعمل قائمة تجهيز لرحلة بهذه التفاصيل:\n'],
  ['قرارات', 'قبل ما أقرر', 'اسألني خمسة أسئلة تكشف ما أغفلته في هذا القرار:\n'],
  ['قرارات', 'أسوأ الاحتمالات', 'افترض أن الخطة فشلت بعد سنة، واذكر الأسباب المرجحة:\n'],
  ['قرارات', 'مراجعة عرض', 'اقرأ العرض التالي وقل ما فيه من غموض أو شروط تضرني، ولست محاميا:\n'],
  ['قرارات', 'ميزانية شهر', 'رتب دخلي ومصاريفي التالية ونبهني للزيادة:\n'],
  ['حاسوب', 'شرح رسالة خطأ', 'اشرح رسالة الخطأ التالية وخطوات إصلاحها بالترتيب:\n'],
  ['حاسوب', 'معادلة إكسل', 'اكتب معادلة إكسل لما يلي واشرحها:\n'],
  ['حاسوب', 'ماكرو وورد', 'اكتب ماكرو وورد لما يلي، واذكر ما يغيره في المستند:\n'],
  ['حاسوب', 'تعبير بحث نمطي', 'اكتب تعبيرا نمطيا للبحث عن التالي مع أمثلة:\n'],
  ['حاسوب', 'أمر PowerShell', 'اكتب أمرا لما يلي واشرح كل جزء ولا تحذف شيئا:\n'],
  ['صحة', 'أسئلة للطبيب', 'رتب أعراضي في ملخص للطبيب مع أسئلة أسألها، من غير تشخيص:\n'],
  ['صحة', 'وجبات الأسبوع', 'اقترح وجبات بسيطة مما عندي:\n'],
  ['صحة', 'روتين تمارين', 'اقترح تمارين خفيفة في البيت لمدة عشرين دقيقة:\n'],
  ['تصميم', 'وصف صورة', 'اكتب وصفا دقيقا لمولد صور من الفكرة التالية:\n'],
  ['تصميم', 'سيناريو فيديو قصير', 'اكتب سيناريو دقيقة: لقطة لقطة مع التعليق:\n'],
  ['تصميم', 'مخطط عرض', 'اقترح شرائح عرض: عنوان كل شريحة وثلاث نقاط:\n'],
  ['يوم', 'موجز الصباح', 'رتب لي يومي من المعلومات التالية: الأولويات الثلاثة، والمواعيد، وأول خطوة:\n'],
];

// سطرين «name:» و«description:» من رأس ملف المهارة المعتاد.
export function parseSkill(text) {
  const source = String(text ?? '').replace(/^\ufeff/, '').replace(/\r\n/g, '\n');
  const head = source.match(/^---\n([\s\S]*?)\n---\n?/);
  const field = (name) => head?.[1].match(new RegExp(`^${name}:\\s*(.+)$`, 'm'))?.[1].trim().replace(/^["']|["']$/g, '');
  const body = (head ? source.slice(head[0].length) : source).trim();
  const name = clip(field('name') ?? body.match(/^#\s*(.+)$/m)?.[1], 80);
  if (!name || !body) throw new Error('الملف مش مهارة: محتاج اسم ومحتوى.');
  return { name, description: clip(field('description'), 300), body: body.slice(0, 20_000) };
}

function checkUrl(value) {
  let url;
  try { url = new URL(String(value)); } catch { throw new Error('العنوان غير صحيح.'); }
  const local = ['127.0.0.1', 'localhost'].includes(url.hostname);
  if (url.username || url.password || !(url.protocol === 'https:' || (local && url.protocol === 'http:'))) throw new Error('العنوان لازم https أو على جهازك.');
  return url.href;
}

async function readRpc(res, id) {
  const text = (await res.text()).slice(0, 2_000_000);
  const lines = res.headers.get('content-type')?.includes('text/event-stream') ? text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)) : [text];
  for (const line of lines) {
    try { const msg = JSON.parse(line); if (msg.id === id) return msg; } catch { /* سطر مش JSON */ }
  }
  throw new Error('الموصل ردّ بشكل غير مفهوم.');
}

// جلسة MCP قصيرة: تعريف ثم طلب واحد.
export async function mcpRequest(url, method, params, fetchFn = fetch, bearer = null) {
  let session = null;
  const send = async (body) => {
    const res = await fetchFn(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000),
      headers: { ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(session ? { 'mcp-session-id': session } : {}) },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(res.status === 401 ? 'الموصل محتاج تسجيل دخول. دوس «سجّل الدخول».' : `الموصل ردّ بخطأ ${res.status}.`);
    session ??= res.headers.get('mcp-session-id');
    return res;
  };
  const rpc = async (id, name, p) => {
    const msg = await readRpc(await send({ jsonrpc: '2.0', id, method: name, params: p }), id);
    if (msg.error) throw new Error(`الموصل: ${String(msg.error.message).slice(0, 200)}`);
    return msg.result;
  };
  await rpc(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'wokala', version: '1' } });
  await (await send({ jsonrpc: '2.0', method: 'notifications/initialized' })).text();
  return rpc(2, method, params);
}

export function createToolkit(store, changed = () => {}, { fetchFn = fetch, tokenFor = async () => null } = {}) {
  store.exec(SCHEMA);
  const one = (table, id) => {
    const row = store.get(`SELECT * FROM ${table} WHERE id=?`, Number(id));
    if (!row) throw new Error('مش موجود.');
    return row;
  };
  const remove = (table, id) => { one(table, id); store.run(`DELETE FROM ${table} WHERE id=?`, Number(id)); changed(); };

  return {
    prompts: () => store.all('SELECT * FROM prompts ORDER BY category, title').map((p) => ({ ...p, versions: JSON.parse(p.versions) })),
    savePrompt({ title, category, body }) {
      const t = clip(title, 80).replace(/\s+/g, ' ');
      const text = redact(String(body ?? '').slice(0, 20_000));
      if (!t || !text.trim()) throw new Error('اكتب اسم الأمر ونصه.');
      const old = store.get('SELECT * FROM prompts WHERE title=?', t);
      const versions = old && old.body !== text ? [{ body: old.body, at: old.updated_at }, ...JSON.parse(old.versions)].slice(0, 10) : JSON.parse(old?.versions ?? '[]');
      store.run('INSERT INTO prompts(title,category,body,versions,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(title) DO UPDATE SET category=excluded.category, body=excluded.body, versions=excluded.versions, updated_at=excluded.updated_at',
        t, clip(category, 40), text, JSON.stringify(versions), now());
      changed();
    },
    removePrompt: (id) => remove('prompts', id),
    addStarterSkills() { for (const text of STARTER_SKILLS) if (!store.get('SELECT 1 x FROM skills WHERE name=?', parseSkill(text).name)) this.addSkill(text); },
    addStarters() { for (const [category, title, body] of STARTER_PROMPTS) if (!store.get('SELECT 1 x FROM prompts WHERE title=?', title)) this.savePrompt({ category, title, body }); },
    // «/اسم باقي الكلام» بيتفك لنص الأمر المحفوظ.
    expand(input) {
      const text = String(input ?? '').trim();
      if (!text.startsWith('/')) return text;
      const found = store.all('SELECT title, body FROM prompts ORDER BY length(title) DESC').find((p) => text === `/${p.title}` || text.startsWith(`/${p.title} `) || text.startsWith(`/${p.title}\n`));
      return found ? `${found.body}\n${text.slice(found.title.length + 1).trim()}`.trim() : text;
    },

    skills: () => store.all('SELECT * FROM skills ORDER BY name').map((s) => ({ ...s, agents: JSON.parse(s.agents) })),
    addSkill(text) {
      const s = parseSkill(text);
      const warnings = [...injectionHints(s.body), ...(/(rm\s+-rf|Remove-Item|Invoke-Expression|\biex\b|curl[^\n]*\|\s*(ba)?sh|DownloadString|-EncodedCommand)/i.test(s.body) ? ['أوامر ممكن تمسح أو تنزّل وتشغّل'] : [])];
      store.run('INSERT INTO skills(name,description,body,created_at) VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET description=excluded.description, body=excluded.body', s.name, s.description, s.body, now());
      store.audit('skill_added', { name: s.name }); changed();
      return { name: s.name, warnings };
    },
    giveSkill(id, agentId, on) {
      const row = one('skills', id);
      const agents = new Set(JSON.parse(row.agents));
      if (on) agents.add(String(agentId)); else agents.delete(String(agentId));
      store.run('UPDATE skills SET agents=? WHERE id=?', JSON.stringify([...agents]), row.id); changed();
    },
    removeSkill: (id) => remove('skills', id),
    skillsFor(agentId) {
      return store.all('SELECT * FROM skills').filter((s) => JSON.parse(s.agents).includes(agentId)).slice(0, 5)
        .map((s) => `مهارة «${s.name}» (طريقة عمل أضافها المالك، اتبعها حين تناسب المهمة):\n${s.body}`).join('\n\n');
    },

    connectors: () => store.all('SELECT * FROM connectors ORDER BY name').map((c) => ({ ...c, tools: JSON.parse(c.tools) })),
    async addConnector({ name, url }) {
      const title = clip(name, 60);
      if (!title) throw new Error('سمّي الموصل.');
      const href = checkUrl(url);
      const result = await mcpRequest(href, 'tools/list', {}, fetchFn, await tokenFor(href));
      const tools = (result?.tools ?? []).slice(0, 60).map((t) => ({ name: clip(t.name, 80), description: clip(t.description, 200), schema: t.inputSchema?.properties ? Object.keys(t.inputSchema.properties).slice(0, 20) : [] }));
      store.run('INSERT INTO connectors(name,url,tools,created_at) VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET url=excluded.url, tools=excluded.tools', title, href, JSON.stringify(tools), now());
      store.audit('connector_added', { name: title, url: href }); changed();
      return tools.length;
    },
    removeConnector: (id) => remove('connectors', id),
    // النداء بضغطة منك، والرد بيانات للقراءة. الوكلاء مابينادوش الموصلات من نفسهم.
    async callTool({ id, tool, args }) {
      const c = one('connectors', id);
      if (!JSON.parse(c.tools).some((t) => t.name === tool)) throw new Error('الأداة مش في الموصل.');
      let parsed;
      try { parsed = JSON.parse(String(args || '{}')); } catch { throw new Error('المعطيات لازم JSON.'); }
      store.audit('connector_call', { connector: c.name, tool });
      const result = await mcpRequest(c.url, 'tools/call', { name: tool, arguments: parsed }, fetchFn, await tokenFor(c.url));
      const text = (result?.content ?? []).filter((x) => x.type === 'text').map((x) => x.text).join('\n') || JSON.stringify(result);
      return text.slice(0, 50_000);
    },
  };
}
