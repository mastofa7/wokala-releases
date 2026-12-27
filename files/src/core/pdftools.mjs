// أدوات PDF على الجهاز: دمج، واستخراج صفحات، ولف، وتحويل صور لـ PDF.
export function parseRange(spec, total) {
  const pages = [];
  for (const part of String(spec ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).split(/[,،]/)) {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!part.trim()) continue;
    if (!m) throw new Error('اكتب الصفحات كده: 1-5، 9، 12-14');
    const a = Number(m[1]); const b = Number(m[2] ?? m[1]);
    if (a < 1 || b > total || a > b) throw new Error(`الصفحات لازم تكون بين 1 و${total}.`);
    for (let i = a; i <= b; i++) pages.push(i - 1);
  }
  return pages.length ? pages : [...Array(total).keys()];
}

export async function pdfTool(op, files, { pages = '', angle = 90 } = {}) {
  const { PDFDocument, degrees } = await import('pdf-lib');
  if (!files.length) throw new Error('اختار ملف.');
  const out = await PDFDocument.create();
  if (op === 'images') {
    for (const data of files) {
      const png = data[0] === 0x89 && data[1] === 0x50;
      if (!png && !(data[0] === 0xff && data[1] === 0xd8)) throw new Error('الصور لازم تكون PNG أو JPG.');
      const image = await (png ? out.embedPng(data) : out.embedJpg(data));
      out.addPage([image.width, image.height]).drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
    }
  } else {
    if (!['merge', 'extract', 'rotate'].includes(op)) throw new Error('عملية غير معروفة.');
    for (const data of op === 'merge' ? files : files.slice(0, 1)) {
      let source;
      try { source = await PDFDocument.load(data); } catch { throw new Error('ملف PDF تالف أو محمي بكلمة سر.'); }
      const chosen = op === 'extract' ? parseRange(pages, source.getPageCount()) : source.getPageIndices();
      const rotate = op === 'rotate' ? new Set(parseRange(pages, source.getPageCount())) : new Set();
      (await out.copyPages(source, chosen)).forEach((page, i) => {
        if (rotate.has(i)) page.setRotation(degrees((page.getRotation().angle + Number(angle) + 360) % 360));
        out.addPage(page);
      });
    }
  }
  return Buffer.from(await out.save());
}
