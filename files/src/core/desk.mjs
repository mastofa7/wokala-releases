// سطح مكتب بنوافذ جوه البرنامج: الوكيل يقترح إجراءات محددة (افتح، رتّب، اقفل) وإنت تطبّقها بضغطة.
const clip = (v, n) => String(v ?? '').slice(0, n);
const num = (v, max, fallback = 0) => (Number.isFinite(Number(v)) ? Math.min(Math.max(Math.round(Number(v)), 0), max) : fallback);

export const cleanWindows = (list) => [].concat(list ?? []).slice(0, 12).map((w, i) => ({
  title: clip(w?.title, 60) || `نافذة ${i + 1}`, text: clip(w?.text, 4000), x: num(w?.x, 800, i * 30), y: num(w?.y, 400, i * 30),
}));

// إجراءات: open {title,text} | close {title} | move {title,x,y} | tile
export function applyOps(windows, ops) {
  let list = cleanWindows(windows);
  for (const op of [].concat(ops ?? []).slice(0, 30)) {
    const title = clip(op?.title, 60);
    if (op?.do === 'open' && title) list = [...list.filter((w) => w.title !== title), cleanWindows([{ ...op, x: op.x ?? list.length * 30, y: op.y ?? list.length * 30 }])[0]];
    else if (op?.do === 'close') list = list.filter((w) => w.title !== title);
    else if (op?.do === 'move') list = list.map((w) => (w.title === title ? { ...w, x: num(op.x, 800, w.x), y: num(op.y, 400, w.y) } : w));
    else if (op?.do === 'tile') list = list.map((w, i) => ({ ...w, x: (i % 3) * 270, y: Math.floor(i / 3) * 190 }));
  }
  return cleanWindows(list);
}

export function proposedOps(text) {
  const block = String(text ?? '').match(/```wokala-windows\n([\s\S]*?)```/)?.[1];
  try { const ops = JSON.parse(block); return Array.isArray(ops) ? ops : null; } catch { return null; }
}
