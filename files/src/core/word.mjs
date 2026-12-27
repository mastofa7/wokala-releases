// إخراج Word عربي من اليمين للشمال، وكل نقل له حاشية حقيقية باسم الكتاب ورقم الصفحة.
import { AlignmentType, Document, FootnoteReferenceRun, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';

const FONT = 'Traditional Arabic';
// حروف التحكم اللي بتبوّظ ملف Word.
const clean = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const run = (text, size) => new TextRun({ text: clean(text), rightToLeft: true, font: FONT, size, sizeComplexScript: size });
const para = (children, extra = {}) => new Paragraph({ bidirectional: true, alignment: AlignmentType.BOTH, spacing: { after: 160 }, children, ...extra });
const lines = (text, size) => String(text).split('\n').filter((l) => l.trim()).map((l) => para([run(l, size)]));

export function buildDocx({ title, intro, quotes = [], body }) {
  const footnotes = {};
  const blocks = [para([run(title || 'نقول', 40)], { heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER })];
  if (intro) blocks.push(...lines(intro, 32));
  if (body) blocks.push(...lines(body, 32));
  quotes.forEach((q, i) => {
    const n = i + 1;
    footnotes[n] = { children: [para([run(`${q.book_title}، ص ${q.page}.`, 24)], { spacing: { after: 0 } })] };
    blocks.push(para([run(`«${q.text.replace(/\s+/g, ' ')}»`, 32), new FootnoteReferenceRun(n)]));
  });
  return Packer.toBuffer(new Document({ footnotes, sections: [{ children: blocks }] }));
}
