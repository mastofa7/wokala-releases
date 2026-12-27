// معمل الصور: فلاتر ومقاسات ونص عربي وشيل خلفية سادة ومسح جزء. كله على جهازك.
import { h } from './dom.js';
import { palettes, traceSvg } from './graphics.js';

const SIZES = [['', 'المقاس الأصلي'], ['1080x1080', 'مربع 1080'], ['1080x1350', 'بوست طولي'], ['1080x1920', 'ستوري'], ['1280x720', 'غلاف فيديو'], ['1200x630', 'غلاف مقال']];
let work = null; // بيتعمل أول ما الشاشة تتفتح
const history = [];
let pick = null; let mode = '';

const ctx = () => work.getContext('2d', { willReadFrequently: true });
const snapshot = () => { history.push(ctx().getImageData(0, 0, work.width, work.height)); if (history.length > 8) history.shift(); };

export function removeBackground(data, width, height, tolerance) {
  const seen = new Uint8Array(width * height);
  const stack = [];
  const start = [0, width - 1, (height - 1) * width, height * width - 1];
  const base = [0, 1, 2].map((c) => start.reduce((n, p) => n + data[p * 4 + c], 0) / start.length);
  const near = (p) => Math.abs(data[p * 4] - base[0]) + Math.abs(data[p * 4 + 1] - base[1]) + Math.abs(data[p * 4 + 2] - base[2]) <= tolerance;
  for (let x = 0; x < width; x++) stack.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y++) stack.push(y * width, y * width + width - 1);
  let removed = 0;
  while (stack.length) {
    const p = stack.pop();
    if (seen[p] || !near(p)) continue;
    seen[p] = 1; data[p * 4 + 3] = 0; removed++;
    const x = p % width;
    if (x > 0) stack.push(p - 1);
    if (x < width - 1) stack.push(p + 1);
    if (p >= width) stack.push(p - width);
    if (p < width * (height - 1)) stack.push(p + width);
  }
  return removed;
}

// مسح مستطيل: كل نقطة جواه بتتحسب من حوافه الأربعة حسب قربها.
export function inpaint(data, width, [x0, y0, x1, y1]) {
  for (let y = y0 + 1; y < y1; y++) for (let x = x0 + 1; x < x1; x++) {
    const edges = [[x0, y, x - x0], [x1, y, x1 - x], [x, y0, y - y0], [x, y1, y1 - y]];
    let weight = 0; const sum = [0, 0, 0, 0];
    for (const [ex, ey, d] of edges) {
      const w = 1 / d; weight += w;
      for (let c = 0; c < 4; c++) sum[c] += data[(ey * width + ex) * 4 + c] * w;
    }
    for (let c = 0; c < 4; c++) data[(y * width + x) * 4 + c] = sum[c] / weight;
  }
}

// مسح حر: النقط المتعلّمة بتتملي من جيرانها شوية بشوية من برّه لجوّه.
export function inpaintMask(data, width, height, mask) {
  const todo = new Uint8Array(mask);
  let left = [];
  for (let p = 0; p < todo.length; p++) if (todo[p]) left.push(p);
  while (left.length) {
    const next = []; const done = [];
    for (const p of left) {
      const x = p % width; const near = [x > 0 && p - 1, x < width - 1 && p + 1, p >= width && p - width, p < width * (height - 1) && p + width].filter((q) => q !== false && !todo[q]);
      if (!near.length) { next.push(p); continue; }
      for (let c = 0; c < 4; c++) data[p * 4 + c] = near.reduce((n, q) => n + data[q * 4 + c], 0) / near.length;
      done.push(p);
    }
    if (!done.length) break;
    for (const p of done) todo[p] = 0;
    left = next;
  }
}

export function createImageLab({ t, render, field, button, card, drafts }) {
  work ??= document.createElement('canvas');
  const edit = (fn) => { snapshot(); fn(); render(); };
  const redraw = (w, h2, draw) => {
    const next = document.createElement('canvas'); next.width = w; next.height = h2;
    draw(next.getContext('2d'));
    work.width = w; work.height = h2; ctx().drawImage(next, 0, 0);
  };
  const filter = (css) => edit(() => redraw(work.width, work.height, (c) => { c.filter = css; c.drawImage(work, 0, 0); }));
  const resize = (value) => {
    if (!value) return;
    const [w, h2] = value.split('x').map(Number);
    edit(() => redraw(w, h2, (c) => { const k = Math.max(w / work.width, h2 / work.height); c.drawImage(work, (w - work.width * k) / 2, (h2 - work.height * k) / 2, work.width * k, work.height * k); }));
  };
  const load = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'hidden', onchange: async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    const image = await createImageBitmap(file);
    const k = Math.min(1, 2000 / Math.max(image.width, image.height));
    work.width = Math.round(image.width * k); work.height = Math.round(image.height * k);
    ctx().drawImage(image, 0, 0, work.width, work.height);
    history.length = 0; drafts.set('il-on', true); render();
  } });
  const at = (e) => {
    const r = work.getBoundingClientRect();
    return [Math.round(Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1) * (work.width - 1)), Math.round(Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1) * (work.height - 1))];
  };
  work.className = 'preview';
  let stroke = null;
  work.onpointerdown = (e) => { if (mode) pick = at(e); if (mode === 'brush') { snapshot(); stroke = [pick]; work.setPointerCapture?.(e.pointerId); } };
  work.onpointermove = (e) => {
    if (mode !== 'brush' || !stroke) return;
    const next = at(e); const [px, py] = stroke.at(-1);
    stroke.push(next);
    const c = ctx(); c.save(); c.strokeStyle = 'rgba(255,0,0,.35)'; c.lineWidth = brush(); c.lineCap = 'round'; c.beginPath(); c.moveTo(px, py); c.lineTo(next[0], next[1]); c.stroke(); c.restore();
  };
  const brush = () => Math.max(6, Math.round(work.width / 40));
  const erase = () => {
    const points = stroke; stroke = null;
    if (!points) return;
    // نرجّع الصورة قبل الخط الأحمر، وبعدين نملا مكانه.
    ctx().putImageData(history.at(-1), 0, 0);
    const layer = document.createElement('canvas'); layer.width = work.width; layer.height = work.height;
    const c = layer.getContext('2d'); c.lineWidth = brush(); c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(...points[0]); for (const p of points) c.lineTo(...p); c.stroke();
    const alpha = c.getImageData(0, 0, layer.width, layer.height).data;
    const mask = new Uint8Array(layer.width * layer.height);
    for (let i = 0; i < mask.length; i++) mask[i] = alpha[i * 4 + 3] > 20 ? 1 : 0;
    const img = ctx().getImageData(0, 0, work.width, work.height);
    inpaintMask(img.data, work.width, work.height, mask);
    ctx().putImageData(img, 0, 0);
  };
  work.onpointerup = (e) => {
    if (!mode || !pick) return;
    const [x, y] = at(e); const from = pick; pick = null;
    if (mode === 'brush') { erase(); return; }
    if (mode === 'erase') {
      const box = [Math.min(from[0], x), Math.min(from[1], y), Math.max(from[0], x), Math.max(from[1], y)];
      if (box[2] - box[0] > 2 && box[3] - box[1] > 2) edit(() => { const img = ctx().getImageData(0, 0, work.width, work.height); inpaint(img.data, work.width, box); ctx().putImageData(img, 0, 0); });
    } else if (mode === 'text') {
      const text = drafts.get('il-text');
      if (text) edit(() => {
        const c = ctx(); const size = Number(drafts.get('il-size')) || Math.round(work.width / 15);
        c.font = `bold ${size}px "Segoe UI", Tahoma, sans-serif`; c.direction = 'rtl'; c.textAlign = 'center';
        c.lineWidth = size / 8; c.strokeStyle = 'rgba(0,0,0,.6)'; c.fillStyle = drafts.get('il-color') ?? '#ffffff';
        c.strokeText(text, x, y); c.fillText(text, x, y);
      });
    }
  };

  const template = (kind) => {
    const text = String(drafts.get('il-text') ?? '').trim();
    if (!text) return alert('اكتب النص الأول.');
    edit(() => {
      const c = ctx(); const W = work.width; const H = work.height; const accent = drafts.get('pal') ?? '#1f7a5c';
      let size = Math.round(W / 14); c.direction = 'rtl'; c.textAlign = 'center'; c.textBaseline = 'middle';
      const font = () => `bold ${size}px "Segoe UI", Tahoma, sans-serif`;
      for (c.font = font(); c.measureText(text).width > W * 0.84 && size > 12; size -= 2) c.font = font();
      c.font = font();
      if (kind === 'band') { c.fillStyle = accent; c.fillRect(0, H - size * 2.4, W, size * 2.4); c.fillStyle = '#fff'; c.fillText(text, W / 2, H - size * 1.2); }
      else if (kind === 'frame') { c.strokeStyle = accent; c.lineWidth = W / 30; c.strokeRect(W / 60, W / 60, W - W / 30, H - W / 30); c.fillStyle = accent; c.fillRect(W * 0.06, H * 0.06, W * 0.88, size * 2); c.fillStyle = '#fff'; c.fillText(text, W / 2, H * 0.06 + size); }
      else { c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.fillText(`«${text}»`, W / 2, H / 2); c.fillStyle = accent; c.fillRect(W * 0.35, H / 2 + size * 1.3, W * 0.3, Math.max(3, size / 10)); }
    });
  };

  return () => {
    const on = drafts.get('il-on');
    const size = h('select', { class: 'narrow', onchange: (e) => resize(e.target.value) }, SIZES.map(([v, l]) => h('option', { value: v }, l)));
    const color = h('input', { type: 'color', value: drafts.get('il-color') ?? '#ffffff', onchange: (e) => drafts.set('il-color', e.target.value) });
    const tool = (name, label) => button(label, () => { mode = mode === name ? '' : name; render(); }, mode === name ? 'primary' : '');
    const seed = drafts.get('pal') ?? '#1f7a5c';
    const swatch = (value) => {
      const c = h('canvas', { width: 46, height: 30, title: value, class: 'swatch', onclick: () => navigator.clipboard.writeText(value) });
      const g = c.getContext('2d'); g.fillStyle = value; g.fillRect(0, 0, 46, 30);
      return c;
    };
    const colors = card(t('palTitle'), h('p', { class: 'mute' }, t('palNote')),
      h('input', { type: 'color', value: seed, onchange: (e) => { drafts.set('pal', e.target.value); render(); } }),
      h('div', { class: 'row' }, button('احفظ اللون ده في المفضلة', () => { localStorage.setItem('favColors', JSON.stringify([...new Set([seed, ...JSON.parse(localStorage.getItem('favColors') || '[]')])].slice(0, 12))); render(); }),
        ...JSON.parse(localStorage.getItem('favColors') || '[]').map((v) => { const c = swatch(v); c.onclick = () => { drafts.set('pal', v); render(); }; return c; })),
      Object.entries(palettes(seed)).map(([name, list]) => h('div', { class: 'row' }, h('span', { class: 'mute' }, name), list.map(swatch))));
    const lab = card(t('labTitle'), h('p', { class: 'mute' }, t('labNote')),
      h('div', { class: 'row' }, button(t('openImage'), () => load.click(), 'primary'), load),
      on && h('div', {},
        h('div', { class: 'row' },
          button(t('labGray'), () => filter('grayscale(1)')), button(t('labWarm'), () => filter('sepia(.5) saturate(1.2)')),
          button(t('labBright'), () => filter('brightness(1.12)')), button(t('labDark'), () => filter('brightness(.9)')),
          button(t('labContrast'), () => filter('contrast(1.2)')), button(t('labSoft'), () => filter('blur(2px)')),
          button(t('labTurn'), () => edit(() => redraw(work.height, work.width, (c) => { c.translate(work.height, 0); c.rotate(Math.PI / 2); c.drawImage(work, 0, 0); }))), size),
        h('div', { class: 'row' },
          button(t('labNoBg'), () => edit(() => { const img = ctx().getImageData(0, 0, work.width, work.height); removeBackground(img.data, work.width, work.height, Number(drafts.get('il-tol')) || 40); ctx().putImageData(img, 0, 0); })),
          button('خلفية جديدة', () => edit(() => redraw(work.width, work.height, (c) => { const fill = c.createLinearGradient(0, 0, 0, work.height); fill.addColorStop(0, drafts.get('pal') ?? '#1f7a5c'); fill.addColorStop(1, '#f4f1e8'); c.fillStyle = fill; c.fillRect(0, 0, work.width, work.height); c.drawImage(work, 0, 0); }))), field('il-tol', 'input', { type: 'number', class: 'num', placeholder: t('labTolerance') }), tool('erase', t('labErase')), tool('brush', 'امسح بالفرشة')),
        h('div', { class: 'row' }, h('span', { class: 'mute' }, 'قوالب (بتاخد النص اللي تحت):'), ...[['قالب شريط', 'band'], ['قالب إطار', 'frame'], ['قالب اقتباس', 'quote']].map(([label, kind]) => button(label, () => template(kind)))),
        h('div', { class: 'row' }, field('il-text', 'input', { placeholder: t('labText') }), field('il-size', 'input', { type: 'number', class: 'num', placeholder: t('labSize') }), color, tool('text', t('labPlace'))),
        work,
        h('div', { class: 'row' },
          button(t('labUndo'), () => { const last = history.pop(); if (last) { work.width = last.width; work.height = last.height; ctx().putImageData(last, 0, 0); render(); } }),
          ((el) => { el.value = String(drafts.get('il-colors') ?? 8); return el; })(h('select', { class: 'narrow', onchange: (e) => drafts.set('il-colors', e.target.value) }, [4, 8, 16, 32].map((n) => h('option', { value: n }, `${n} لون`)))),
          button(t('labSvg'), () => {
            const k = Math.min(1, 600 / Math.max(work.width, work.height));
            const small = document.createElement('canvas'); small.width = Math.round(work.width * k); small.height = Math.round(work.height * k);
            const c = small.getContext('2d'); c.drawImage(work, 0, 0, small.width, small.height);
            const svg = traceSvg(c.getImageData(0, 0, small.width, small.height).data, small.width, small.height, { colors: Number(drafts.get('il-colors')) || 8 });
            h('a', { href: URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), download: 'رسم.svg' }).click();
          }),
          button(t('labSave'), () => work.toBlob((blob) => h('a', { href: URL.createObjectURL(blob), download: 'صورة.png' }).click()), 'primary'))));
    return [lab, colors];
  };
}
