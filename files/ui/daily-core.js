// منطق الأدوات اليومية، من غير واجهة عشان يتختبر لوحده.
const pad = (n) => String(n).padStart(2, '0');
const hm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const toMin = (s, fallback) => { const m = /^(\d{1,2}):(\d{2})$/.exec(s ?? ''); return m ? +m[1] * 60 + +m[2] : fallback; };

// سطر لكل مهمة: «العنوان | دقايق | أولوية 1-3 | موعد ثابت HH:MM» (آخر تلاتة اختياري).
export function planDay(text, { start = '09:00', end = '18:00', rest = 10 } = {}) {
  const items = String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean).map((l, i) => {
    const [title, minutes, priority, at] = l.split('|').map((x) => x.trim());
    return { title, minutes: Math.min(Math.max(parseInt(minutes, 10) || 30, 5), 600), priority: Math.min(Math.max(parseInt(priority, 10) || 2, 1), 3), at: toMin(at, null), i };
  });
  const from = toMin(start, 540), to = toMin(end, 1080);
  const slots = items.filter((x) => x.at !== null).map((x) => ({ title: x.title, from: x.at, to: x.at + x.minutes, fixed: true }));
  const left = [];
  for (const x of items.filter((q) => q.at === null).sort((a, b) => a.priority - b.priority || a.i - b.i)) {
    let t = from;
    for (const s of [...slots].sort((a, b) => a.from - b.from)) { if (t + x.minutes <= s.from) break; t = Math.max(t, s.to + rest); }
    if (t + x.minutes > to) left.push(x.title); else slots.push({ title: x.title, from: t, to: t + x.minutes });
  }
  return { slots: slots.sort((a, b) => a.from - b.from).map((s) => ({ ...s, label: `${hm(s.from)} - ${hm(s.to)}` })), left };
}

export function planIcs(slots, date) {
  const d = date.replaceAll('-', '');
  const esc = (s) => String(s).replace(/([,;\\])/g, '\\$1');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//wokala//ar', ...slots.flatMap((s, i) => ['BEGIN:VEVENT', `UID:${d}-${i}@wokala`, `DTSTAMP:${d}T000000`, `DTSTART:${d}T${hm(s.from).replace(':', '')}00`, `DTEND:${d}T${hm(s.to).replace(':', '')}00`, `SUMMARY:${esc(s.title)}`, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
}

const FILLERS = ['يعني', 'اه', 'آه', 'أه', 'امم', 'إمم', 'اممم', 'ممم', 'طيب', 'خلاص كده', 'زي ما تقول', 'مش عارف ايه', 'um', 'uh', 'erm', 'you know'];
export function cleanTranscript(text, seconds = 0) {
  const counts = {};
  let out = String(text ?? '');
  for (const f of [...FILLERS].sort((a, b) => b.length - a.length)) {
    out = out.replace(new RegExp(`(^|[\\s،,.!؟?])${f}(?=$|[\\s،,.!؟?])`, 'g'), (m, before) => { counts[f] = (counts[f] ?? 0) + 1; return before; });
  }
  out = out.replace(/(^|\s)(\S{2,})(?:\s+\2)+(?=\s|$)/g, '$1$2').replace(/[ \t]{2,}/g, ' ').replace(/ ([،,.!؟?])/g, '$1').replace(/([،,])\s*(?=[،,.])/g, '').trim();
  const words = String(text ?? '').split(/\s+/).filter(Boolean).length;
  return { out, counts, removed: Object.values(counts).reduce((a, b) => a + b, 0), words, perMinute: seconds > 0 ? Math.round(words * 60 / seconds) : null };
}

const xml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// سطور «اسم: رقم» بتطلع أعمدة، وسطور من غير أرقام بتطلع خط زمني بالترتيب.
export function infographic(title, text, color = '#2f7d5b') {
  const rows = String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 30).map((l) => {
    const m = /^(.*?)[:：]\s*([\d.,]+)\s*(%?)$/.exec(l);
    return m ? { label: m[1], value: Number(m[2].replaceAll(',', '')), unit: m[3] } : { label: l, value: null };
  });
  if (!rows.length) throw new Error('اكتب سطر على الأقل.');
  // كلام عادي فيه أرقام في كل سطر: ناخد أول رقم قيمة، والباقي اسمه.
  const digits = (s) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace(/٫/g, '.').replace(/٬/g, ',');
  if (rows.length > 1 && !rows.every((r) => r.value !== null)) {
    const found = rows.map((r) => r.value !== null ? r : (() => {
      const line = digits(r.label); const m = /(\d[\d,]*(?:\.\d+)?)\s*(%|٪)?/.exec(line);
      return m ? { label: `${line.slice(0, m.index)}${line.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim(), value: Number(m[1].replaceAll(',', '')), unit: m[2] ? '%' : '' } : null;
    })());
    if (found.every(Boolean)) rows.splice(0, rows.length, ...found);
  }
  const bars = rows.every((r) => Number.isFinite(r.value));
  const W = 900, H = 110 + rows.length * 56, max = bars ? Math.max(...rows.map((r) => r.value), 1) : 1;
  const body = rows.map((r, i) => {
    const y = 96 + i * 56;
    if (bars) { const w = Math.max(2, (r.value / max) * 470); return `<text x="860" y="${y + 22}" font-size="18">${xml(r.label.slice(0, 32))}</text><rect x="${560 - w}" y="${y}" width="${w}" height="32" rx="6" fill="${color}"/><text x="${550 - w}" y="${y + 22}" font-size="16">${xml(r.value + r.unit)}</text>`; }
    return `${i < rows.length - 1 ? `<path d="M840 ${y + 16}v56" stroke="${color}" stroke-width="3"/>` : ''}<circle cx="840" cy="${y + 16}" r="15" fill="${color}"/><text x="840" y="${y + 22}" font-size="15" fill="#fff" text-anchor="middle">${i + 1}</text><text x="810" y="${y + 22}" font-size="18">${xml(r.label.slice(0, 80))}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" direction="rtl" font-family="Segoe UI, Tahoma"><rect width="${W}" height="${H}" fill="#fffdf8"/><text x="860" y="52" font-size="28" font-weight="700" fill="#222">${xml(title || 'رسم توضيحي')}</text><g fill="#222">${body}</g></svg>`;
}

// «س: السؤال» وبعده الاختيارات كل واحد في سطر، والصح قبله *. أي سطر تاني = شريحة شرح.
export function quizHtml(title, text) {
  const slides = [];
  for (const line of String(text ?? '').split('\n').map((l) => l.trim())) {
    if (!line) continue;
    const q = /^س\s*[:：]\s*(.+)/.exec(line);
    if (q) slides.push({ q: q[1], options: [] });
    else if (slides.at(-1)?.options && /^(\*|-)/.test(line)) {
      const jump = /^(.*?)\s*>\s*(\d+)$/.exec(line.slice(1).trim());
      slides.at(-1).options.push({ text: jump ? jump[1] : line.slice(1).trim(), right: line[0] === '*', ...(jump && { go: Number(jump[2]) }) });
    }
    else slides.push({ note: line });
  }
  if (!slides.length) throw new Error('اكتب شرح أو سؤال.');
  if (slides.some((s) => s.options && !s.options.some((o) => o.right))) throw new Error('كل سؤال محتاج اختيار صح قبله *.');
  const body = slides.map((s, i) => `<section${i ? ' hidden' : ''}>${s.q ? `<h2>${xml(s.q)}</h2>${s.options.map((o) => `<button data-r="${o.right ? 1 : 0}"${o.go ? ` data-go="${o.go}"` : ''}>${xml(o.text)}</button>`).join('')}` : `<h2>${xml(s.note)}</h2>`}</section>`).join('');
  return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${xml(title || 'عرض تفاعلي')}</title><style>body{font-family:Segoe UI,Tahoma;background:#10201a;color:#f4efe2;max-width:760px;margin:auto;padding:6vh 20px;text-align:center}button{display:block;width:100%;margin:10px 0;padding:14px;font:inherit;font-size:18px;border:2px solid #456;border-radius:10px;background:#18332a;color:inherit;cursor:pointer}.ok{background:#2f7d5b}.no{background:#8d3b32}nav{display:flex;gap:10px;margin-top:24px}</style><h1>${xml(title || 'عرض تفاعلي')}</h1>${body}<nav><button id="p">السابق</button><button id="n">التالي</button></nav><p id="s"></p><script>const S=[...document.querySelectorAll('section')];let i=0,score=0;const total=S.filter(x=>x.querySelector('[data-r]')).length;const show=()=>{S.forEach((x,k)=>x.hidden=k!==i);document.getElementById('s').textContent=(i+1)+' / '+S.length+(total?' · النتيجة '+score+' من '+total:'')};document.getElementById('n').onclick=()=>{i=Math.min(S.length-1,i+1);show()};document.getElementById('p').onclick=()=>{i=Math.max(0,i-1);show()};document.addEventListener('click',e=>{const b=e.target.closest('[data-r]');if(!b)return;const sec=b.parentElement;if(sec.dataset.done)return;sec.dataset.done=1;b.className=b.dataset.r==='1'?'ok':'no';if(b.dataset.r==='1')score++;else sec.querySelector('[data-r="1"]').className='ok';show();if(b.dataset.go){setTimeout(()=>{i=Math.max(0,Math.min(S.length-1,b.dataset.go-1));show()},700)}});show()</script>`;
}

// مقارنة اللي اتقال (بعد تحويله نص) بالمطلوب، كلمة كلمة.
export function sayScore(target, heard) {
  const clean = (s) => String(s ?? '').toLowerCase().replace(/[\u064b-\u065f\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').match(/[\p{L}\p{N}']+/gu) ?? [];
  const want = clean(target); const got = clean(heard);
  if (!want.length) throw new Error('اكتب الجملة اللي هتتمرن عليها.');
  let at = 0;
  const words = want.map((w) => { const i = got.indexOf(w, at); if (i < 0 || i > at + 2) return { w, ok: false }; at = i + 1; return { w, ok: true }; });
  return { score: Math.round((words.filter((x) => x.ok).length / words.length) * 100), words, heard };
}

export function readingStats(log, today = new Date().toISOString().slice(0, 10)) {
  const days = new Set(log.map((e) => e.date));
  let streak = 0;
  for (let d = new Date(today + 'T12:00:00Z'); days.has(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() - 1)) streak++;
  const books = {};
  for (const e of log) books[e.book] = (books[e.book] ?? 0) + e.pages;
  const total = log.reduce((a, e) => a + e.pages, 0);
  return { total, days: days.size, streak, perDay: days.size ? Math.round(total / days.size) : 0, books: Object.entries(books).sort((a, b) => b[1] - a[1]) };
}

const STOP = new Set('من في على الى إلى عن مع أو و ثم أن إن كان التي الذي هذا هذه كل ما لا the a an of to in on and or for with is are be as we you our your'.split(' '));
const norm = (s) => s.toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة$/, 'ه').replace(/ى$/, 'ي').replace(/^(وال|بال|كال|لل|ال)(?=.{3,})/, '');
const tokens = (s) => String(s ?? '').match(/[\p{L}\p{N}+#.]{2,}/gu)?.map((w) => w.replace(/\.+$/, '')) ?? [];
// توافق السيرة مع إعلان الوظيفة: كلمات الإعلان المتكررة، وأنهي منها في السيرة.
export function atsMatch(cv, job) {
  const freq = new Map();
  for (const w of tokens(job)) { const k = norm(w); if (k.length > 1 && !STOP.has(w.toLowerCase())) freq.set(k, { word: w, n: (freq.get(k)?.n ?? 0) + 1 }); }
  if (!freq.size) throw new Error('الصق نص الإعلان.');
  const have = new Set(tokens(cv).map(norm));
  const keys = [...freq].sort((a, b) => b[1].n - a[1].n).slice(0, 30);
  const missing = keys.filter(([k]) => !have.has(k)).map(([, v]) => v.word);
  const checks = [[/@/, 'بريد إلكتروني'], [/\+?\d[\d ()-]{8,}/, 'رقم تليفون']].filter(([re]) => !re.test(cv)).map(([, n]) => n);
  return { score: Math.round((1 - missing.length / keys.length) * 100), missing, lacks: checks };
}

// أخطاء عربي شائعة ومضمونة. ما بيصلّحش النحو.
const RULES = [
  [/,/g, '،', 'فاصلة إنجليزي'], [/\?/g, '؟', 'استفهام إنجليزي'],
  [/ {2,}/g, ' ', 'مسافات مكررة'], [/ +([،؛:.!؟])/g, '$1', 'مسافة قبل علامة ترقيم'], [/([،؛؟])(?=\p{L})/gu, '$1 ', 'مسافة ناقصة بعد الترقيم'],
  [/(^|\s)و +(?=\p{L})/gu, '$1و', 'واو العطف منفصلة'], [/(^|\s)ان شاء الله/g, '$1إن شاء الله', 'إن شاء الله'], [/(^|\s)انشاء الله/g, '$1إن شاء الله', 'إن شاء الله'],
  [/(^|\s)(لاكن|لأكن)(?=\s|$)/g, '$1لكن', 'لكن'], [/(^|\s)هاذا(?=\s|$)/g, '$1هذا', 'هذا'], [/(^|\s)هاذه(?=\s|$)/g, '$1هذه', 'هذه'], [/(^|\s)ذالك(?=\s|$)/g, '$1ذلك', 'ذلك'],
  [/(^|\s)إسم(?=\s|$)/g, '$1اسم', 'همزة وصل في «اسم»'], [/(^|\s)إبن(?=\s|$)/g, '$1ابن', 'همزة وصل في «ابن»'],
];
export function proofArabic(text) {
  let out = String(text ?? '');
  const found = [];
  for (const [re, to, name] of RULES) {
    const n = out.match(re)?.length ?? 0;
    if (n && /[؀-ۿ]/.test(out)) { out = out.replace(re, to); found.push(`${name}: ${n}`); }
  }
  return { out, found };
}

export function emailScore(subject, body) {
  const words = tokens(body).length, notes = [];
  const rule = (ok, note) => { if (!ok) notes.push(note); };
  rule(subject.trim().length >= 8 && subject.trim().length <= 60, 'العنوان المناسب من 8 لـ 60 حرف.');
  rule(words >= 30 && words <= 150, `الرسالة ${words} كلمة. الأنسب من 30 لـ 150.`);
  rule(/[?؟]|ممكن|تحب|هل |could|would|can /i.test(body), 'مفيش طلب واضح أو سؤال في الآخر.');
  rule(!/مجان|عرض محدود|اضغط هنا|اربح|free|click here|!!/i.test(subject + ' ' + body), 'فيه كلمات بتودّي البريد للمهملات.');
  rule((body.match(/(^|\s)(أنا|إحنا|نحن|شركتنا|we|i)(?=\s)/gi)?.length ?? 0) <= (body.match(/(^|\s)(إنت|حضرتك|أنت|you)(?=\s)|[كَ]م(?=\s|$)/gi)?.length ?? 0) + 2, 'الكلام عنك أكتر من الكلام عن اللي بتكلمه.');
  rule(body.split(/\n\s*\n/).every((p) => tokens(p).length <= 60), 'فيه فقرة طويلة. قسّمها.');
  return { score: Math.max(0, 100 - notes.length * 17), words, notes };
}

// اختبار تقاطع متوسطين على أسعار إغلاق. للتعلم بس، مش نصيحة استثمار.
export function backtest(csv, fast = 10, slow = 30) {
  const prices = String(csv ?? '').split('\n').map((l) => Number(l.trim().split(/[,;\t]/).at(-1))).filter((n) => Number.isFinite(n) && n > 0);
  if (!(fast >= 2 && slow > fast)) throw new Error('المتوسط السريع لازم يبقى أصغر من البطيء.');
  if (prices.length <= slow + 2) throw new Error(`محتاج أكتر من ${slow + 2} سعر.`);
  const avg = (i, n) => prices.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n;
  let cash = 1, units = 0, trades = 0, peak = 1, drop = 0;
  // القرار بسعر النهارده والتنفيذ بسعر بكرة، عشان ما نغشش بمعرفة المستقبل.
  for (let i = slow - 1; i < prices.length - 1; i++) {
    const up = avg(i, fast) > avg(i, slow), next = prices[i + 1];
    if (up && !units) { units = cash / next; cash = 0; trades++; } else if (!up && units) { cash = units * next; units = 0; trades++; }
    const value = cash + units * next; peak = Math.max(peak, value); drop = Math.max(drop, 1 - value / peak);
  }
  const final = cash + units * prices.at(-1);
  return { days: prices.length, trades, result: Math.round((final - 1) * 1000) / 10, hold: Math.round((prices.at(-1) / prices[slow] - 1) * 1000) / 10, drop: Math.round(drop * 1000) / 10 };
}

export function logStats(log) {
  const by = {};
  for (const e of log) (by[e.kind] ??= []).push(e);
  const moods = (by['يومية'] ?? []).filter((e) => e.score);
  return { by, mood: moods.length ? Math.round(moods.reduce((a, e) => a + e.score, 0) / moods.length * 10) / 10 : null };
}

// خريطة ذهنية من نص: أول سطر هو المركز، والمسافات في أول السطر بتحدد المستوى.
export function mindmap(text) {
  const lines = String(text ?? '').split('\n').filter((l) => l.trim()).slice(0, 120);
  if (lines.length < 2) throw new Error('اكتب العنوان، وتحته فرع في كل سطر. مسافتين قبل السطر يعني فرع من اللي فوقه.');
  const root = { text: lines[0].trim(), depth: -1, kids: [] };
  const stack = [root];
  for (const line of lines.slice(1)) {
    const node = { text: line.trim().replace(/^[-*•]\s*/, ''), depth: line.match(/^\s*/)[0].replace(/\t/g, '  ').length, kids: [] };
    while (stack.length > 1 && stack.at(-1).depth >= node.depth) stack.pop();
    stack.at(-1).kids.push(node); stack.push(node);
  }
  const ROW = 44, COL = 230, W = 200;
  let leaf = 0, deep = 0;
  const place = (n, level) => {
    deep = Math.max(deep, level);
    n.level = level;
    n.kids.forEach((k) => place(k, level + 1));
    n.y = n.kids.length ? (n.kids[0].y + n.kids.at(-1).y) / 2 : 30 + leaf++ * ROW;
  };
  place(root, 0);
  const width = (deep + 1) * COL + 20, height = leaf * ROW + 30, hues = [210, 150, 30, 280, 0, 100];
  const x = (n) => width - 10 - W - n.level * COL; // من اليمين للشمال
  const parts = [];
  const draw = (n, hue) => {
    for (const [i, k] of n.kids.entries()) {
      const h = n.level === 0 ? hues[i % hues.length] : hue;
      parts.push(`<path d="M${x(n)},${n.y} C${x(n) - 25},${n.y} ${x(k) + W + 25},${k.y} ${x(k) + W},${k.y}" fill="none" stroke="hsl(${h},60%,55%)" stroke-width="2"/>`);
      draw(k, h);
    }
    parts.push(`<rect x="${x(n)}" y="${n.y - 17}" width="${W}" height="34" rx="8" fill="hsl(${hue},55%,${n.level ? 94 : 30}%)"/>`,
      `<text x="${x(n) + W / 2}" y="${n.y + 5}" text-anchor="middle" direction="rtl" font-size="14" fill="${n.level ? '#111' : '#fff'}">${xml(n.text.slice(0, 30))}<title>${xml(n.text)}</title></text>`);
  };
  draw(root, 210);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Segoe UI, Tahoma, sans-serif"><rect width="100%" height="100%" fill="#fff"/>${parts.join('')}</svg>`;
}

// بطاقات مذاكرة بصناديق ليتنر: كل إجابة صح تأخر المراجعة، والغلط يرجّعها لأول صندوق.
const GAPS = [0, 1, 3, 7, 16, 35];
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
export function parseCards(text) {
  return String(text ?? '').split('\n').map((l) => l.split('|').map((s) => s.trim())).filter((p) => p[0] && p[1]).map(([q, a]) => ({ q: q.slice(0, 500), a: a.slice(0, 1000) }));
}
export const gradeCard = (card, right, today) => {
  const box = right ? Math.min((card.box ?? 0) + 1, GAPS.length - 1) : 0;
  return { ...card, box, due: addDays(today, GAPS[box]) };
};
export const dueCards = (cards, today) => cards.filter((c) => !c.due || c.due <= today);
