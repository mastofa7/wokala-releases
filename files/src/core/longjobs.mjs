// مهام على كتاب كامل: الصفحات بتتقسم دفعات، وكل دفعة بتتنفذ لوحدها، فالكتاب الطويل مايقعش في نص الطريق.
const CHUNK = 6000;
const MAX_CHUNKS = 150;

export const OPS = {
  summary: {
    title: 'تلخيص', merge: 'ادمج الملخصات الجزئية دي في ملخص واحد متسلسل بعناوين، من غير تكرار، واحتفظ بأرقام الصفحات.',
    ask: 'لخّص الصفحات دي تلخيصًا أمينًا بأسلوب واضح، وبعد كل فكرة اذكر رقم صفحتها بين قوسين زي ما هو مكتوب في علامة [ص] فوق النص. ماتضيفش حاجة من عندك.',
  },
  proofread: { title: 'تدقيق لغوي', ask: 'دقّق النص دا لغويًا وإملائيًا. ماتغيّرش المعنى ولا النقول. رد بقايمة مرقمة: (ص) الخطأ ← الصواب، والسبب في كلمتين. لو مفيش أخطاء قول «لا ملاحظات».' },
  translate_en: { title: 'ترجمة للإنجليزية', ask: 'ترجم الصفحات دي للإنجليزية ترجمة أمينة كاملة، واحتفظ بعلامات [ص].' },
  translate_ar: { title: 'ترجمة للعربية', ask: 'ترجم الصفحات دي للعربية الفصيحة ترجمة أمينة كاملة، واحتفظ بعلامات [ص].' },
  names: { title: 'فهرس الأعلام', ask: 'استخرج أسماء الأعلام (الأشخاص) المذكورين في الصفحات. رد بسطر لكل علم بالشكل ده بالظبط: الاسم | رقم الصفحة. من غير أي كلام تاني.' },
  cards: { title: 'بطاقات مذاكرة', ask: 'اعمل بطاقات مذاكرة من الصفحات دي. رد بسطر لكل بطاقة بالشكل ده بالظبط: السؤال | الإجابة (ص رقم). من غير أي كلام تاني.' },
  questions: { title: 'أسئلة اختبار', ask: 'ضع أسئلة اختبار متنوعة على الصفحات دي (اختيار من متعدد وصح وخطأ ومقالي)، وفي الآخر نموذج الإجابة بأرقام الصفحات.' },
};

export function chunkPages(pages, size = CHUNK) {
  const chunks = [];
  let current = null;
  for (const p of pages) {
    const text = String(p.text ?? '').trim();
    for (let i = 0; i < text.length; i += size) {
      const piece = `[ص ${p.printed}]\n${text.slice(i, i + size)}`;
      if (!current || current.text.length + piece.length > size) { current = { from: p.printed, to: p.printed, text: piece }; chunks.push(current); }
      else { current.text += `\n\n${piece}`; current.to = p.printed; }
    }
  }
  return chunks;
}

export function loadJob(store, { bookId, op, from, to }, size = CHUNK) {
  if (!Object.hasOwn(OPS, op)) throw new Error('عملية غير معروفة.');
  const book = store.get('SELECT * FROM books WHERE id=?', Number(bookId));
  if (!book) throw new Error('الكتاب مش موجود.');
  const first = Math.max(1, Number(from) || 1); const last = Number(to) || book.pages;
  const pages = store.all('SELECT text, page + ? AS printed FROM pages WHERE book_id=? AND page BETWEEN ? AND ? ORDER BY page', book.page_offset, book.id, first, last);
  const chunks = chunkPages(pages, size);
  if (!chunks.length) throw new Error('الصفحات دي مفيهاش نص. لو الكتاب مصور، شغّل التعرف على الحروف الأول.');
  if (chunks.length > MAX_CHUNKS * (CHUNK / size)) throw new Error(`النطاق كبير (${chunks.length} دفعة). قسّمه لأقل من ${MAX_CHUNKS}.`);
  return { book, first, last, chunks };
}

// فهرس الأعلام بيتجمع بالكود، مش بالوكيل: كل اسم وصفحاته مرتبة.
export function mergeNames(outputs) {
  const names = new Map();
  for (const line of outputs.join('\n').split('\n')) {
    const m = line.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').match(/^([^|]{2,80})\|\s*(?:ص\s*)?([\d٠-٩]+)\s*\|?$/);
    if (!m) continue;
    const name = m[1].trim();
    const page = Number(m[2].replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    if (!names.has(name)) names.set(name, new Set());
    names.get(name).add(page);
  }
  return [...names].sort((a, b) => a[0].localeCompare(b[0], 'ar')).map(([n, p]) => `- ${n}: ${[...p].sort((a, b) => a - b).join('، ')}`).join('\n');
}
