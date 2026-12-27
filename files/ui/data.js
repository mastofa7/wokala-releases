// شاشة «الملفات»: جدول ورسم بياني، وأدوات PDF، وتعديل صورة. الصورة بتتعدل في النافذة من غير ما تتبعت لأي مكان.
import { h } from './dom.js';

const local = { sheet: null, image: null, busy: false };
const SVG = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, text) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
};
const toNumber = (v) => {
  const n = Number(String(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,،%\s]/g, ''));
  return String(v).trim() === '' || !Number.isFinite(n) ? null : n;
};

export function columnStats(rows, i) {
  const values = rows.map((r) => toNumber(r[i])).filter((v) => v !== null);
  if (!values.length || values.length < rows.length * 0.6) return null;
  const sum = values.reduce((a, b) => a + b, 0);
  return { count: values.length, sum, avg: sum / values.length, min: Math.min(...values), max: Math.max(...values) };
}

// تجميع: مجموع عمود الأرقام لكل قيمة في عمود التصنيف.
export function group(rows, by, value) {
  const out = new Map();
  for (const r of rows) out.set(r[by] || '—', (out.get(r[by] || '—') ?? 0) + (value === null ? 1 : toNumber(r[value]) ?? 0));
  return [...out].slice(0, 30);
}

// خط اتجاه (مربعات صغرى) والقيمة الجاية لو الاتجاه فضل.
export function forecast(values) {
  const n = values.length;
  if (n < 3) return null;
  const mx = (n - 1) / 2; const my = values.reduce((a, b) => a + b, 0) / n;
  const slope = values.reduce((a, y, x) => a + (x - mx) * (y - my), 0) / values.reduce((a, y, x) => a + (x - mx) ** 2, 0);
  return { slope, next: my + slope * (n - mx) };
}

export function chart(points, type) {
  const W = 640; const H = 300; const pad = 40;
  const max = Math.max(...points.map((p) => p[1]), 0); const min = Math.min(...points.map((p) => p[1]), 0);
  const range = max - min || 1;
  const y = (v) => H - pad - ((v - min) / range) * (H - pad * 2);
  const step = (W - pad * 2) / points.length;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' });
  svg.append(s('line', { x1: pad, x2: W - pad, y1: y(0), y2: y(0), class: 'axis' }));
  points.forEach(([label, value], i) => {
    const x = pad + i * step + step / 2;
    if (type === 'bar') svg.append(s('rect', { x: x - step * 0.35, width: step * 0.7, y: Math.min(y(value), y(0)), height: Math.abs(y(value) - y(0)), class: 'bar' }));
    else svg.append(s('circle', { cx: x, cy: y(value), r: 4, class: 'bar' }));
    if (points.length <= 16) {
      svg.append(s('text', { x, y: H - pad + 16, 'text-anchor': 'middle' }, String(label).slice(0, 10)));
      svg.append(s('text', { x, y: Math.min(y(value), y(0)) - 6, 'text-anchor': 'middle' }, String(Math.round(value * 100) / 100)));
    }
  });
  if (type === 'line') svg.append(s('polyline', { points: points.map((p, i) => `${pad + i * step + step / 2},${y(p[1])}`).join(' '), class: 'line' }));
  return svg;
}

export function createDataViews({ t, render, field, button, card, drafts, token, getState }) {
  const post = async (url, body, headers = {}) => {
    const res = await fetch(url, { method: 'POST', headers: { 'x-ui-token': token, ...headers }, body });
    if (!res.ok) throw new Error((await res.json()).error);
    return res;
  };
  const save = (blob, name) => h('a', { href: URL.createObjectURL(blob), download: name }).click();
  const picker = (accept, multiple, onfiles) => h('input', { type: 'file', accept, multiple, onchange: async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    local.busy = true; render();
    try { await onfiles(files); } catch (err) { alert(err.message); }
    local.busy = false; render();
  } });
  const select = (key, options) => {
    const el = h('select', { id: key, class: 'narrow', onchange: (e) => { drafts.set(key, e.target.value); render(); } }, options.map(([v, l]) => h('option', { value: v }, l)));
    if (drafts.has(key)) el.value = drafts.get(key);
    return el;
  };

  function sheet() {
    const d = local.sheet;
    const load = picker('.csv,.tsv,.xlsx', false, async ([file]) => {
      local.sheet = await (await post(`/api/sheet?name=${encodeURIComponent(file.name)}`, file)).json();
      drafts.delete('by'); drafts.delete('value');
    });
    let body = null;
    if (d) {
      const stats = d.header.map((_, i) => columnStats(d.rows, i));
      const numeric = stats.map((x, i) => x && i).filter((x) => x !== null);
      const by = select('by', d.header.map((n, i) => [String(i), n || `#${i + 1}`]));
      const value = select('value', [...numeric.map((i) => [String(i), d.header[i]]), ['', t('countRows')]]);
      const type = select('chart', [['bar', t('barChart')], ['line', t('lineChart')]]);
      const points = group(d.rows, Number(by.value), value.value === '' ? null : Number(value.value));
      const graph = chart(points, type.value);
      body = [
        h('p', { class: 'mute' }, `${d.rows.length} ${t('rowsUnit')}${d.truncated ? ` (${t('truncated')})` : ''}`),
        h('div', { class: 'scroll' }, h('table', { class: 'grid' }, h('tr', {}, d.header.map((c) => h('th', { dir: 'auto' }, c))), d.rows.slice(0, 20).map((r) => h('tr', {}, r.map((c) => h('td', { dir: 'auto' }, c)))))),
        numeric.length > 0 && h('ul', {}, numeric.map((i) => h('li', {}, `${d.header[i]}: ${t('sum')} ${+stats[i].sum.toFixed(2)} · ${t('avg')} ${+stats[i].avg.toFixed(2)} · ${t('min')} ${stats[i].min} · ${t('max')} ${stats[i].max}`))),
        h('div', { class: 'row' }, h('label', {}, t('groupBy'), by), h('label', {}, t('valueCol'), value), h('label', {}, t('chartType'), type)),
        graph,
        type.value === 'line' && forecast(points.map((p) => p[1])) && h('p', { class: 'mute' }, `لو الاتجاه فضل زي ما هو، القيمة الجاية حوالي ${+forecast(points.map((p) => p[1])).next.toFixed(2)} (تقدير بخط مستقيم، مش ضمان).`),
        button(t('saveChart'), () => save(new Blob([new XMLSerializer().serializeToString(graph)], { type: 'image/svg+xml' }), 'رسم.svg')),
      ];
    }
    return card(t('sheetTitle'), h('p', { class: 'mute' }, t('sheetNote')), load, body);
  }

  function pdf() {
    const pages = field('pdf-pages', 'input', { placeholder: '1-5، 9' });
    const angle = select('pdf-angle', [['90', '90°'], ['180', '180°'], ['270', '270°']]);
    const send = (op) => picker(op === 'images' ? 'image/png,image/jpeg' : '.pdf', op === 'merge' || op === 'images', async (files) => {
      if (files.reduce((n, f) => n + f.size, 0) > 200 * 1024 ** 2) throw new Error('الملفات أكبر من 200 ميجا.');
      const data = await Promise.all(files.map((f) => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result.split(',')[1]); r.readAsDataURL(f); })));
      const res = await post('/api/pdf', JSON.stringify({ op, files: data, pages: pages.value, angle: angle.value }));
      save(await res.blob(), `${op}.pdf`);
    });
    return card(t('pdfTitle'), h('p', { class: 'mute' }, t('pdfNote')),
      h('label', {}, t('pdf_merge'), send('merge')),
      h('div', { class: 'row' }, h('label', {}, t('pdfPages'), pages), h('label', {}, t('pdfAngle'), angle)),
      h('label', {}, t('pdf_extract'), send('extract')), h('label', {}, t('pdf_rotate'), send('rotate')), h('label', {}, t('pdf_images'), send('images')),
      local.busy && h('p', { class: 'mute' }, t('loading')));
  }

  function image() {
    const load = picker('image/*', false, async ([file]) => { local.image = { bitmap: await createImageBitmap(file), name: file.name.replace(/\.[^.]+$/, '') }; });
    const img = local.image;
    let body = null;
    if (img) {
      const num = (key, label, fallback, min, max) => {
        const el = h('input', { type: 'range', min, max, value: drafts.get(key) ?? fallback, oninput: (e) => { drafts.set(key, e.target.value); draw(); } });
        return h('label', {}, label, el);
      };
      const canvas = h('canvas', { class: 'preview' });
      const draw = () => {
        const scale = Number(drafts.get('img-scale') ?? 100) / 100;
        const turn = Number(drafts.get('img-turn') ?? 0);
        const w = Math.max(1, Math.round(img.bitmap.width * scale)); const height = Math.max(1, Math.round(img.bitmap.height * scale));
        canvas.width = turn % 2 ? height : w; canvas.height = turn % 2 ? w : height;
        const c = canvas.getContext('2d');
        c.filter = `brightness(${drafts.get('img-bright') ?? 100}%) contrast(${drafts.get('img-contrast') ?? 100}%) grayscale(${drafts.get('img-gray') ?? 0}%)`;
        c.translate(canvas.width / 2, canvas.height / 2); c.rotate((turn * Math.PI) / 2);
        c.drawImage(img.bitmap, -w / 2, -height / 2, w, height);
      };
      const out = (type, ext) => () => canvas.toBlob((b) => save(b, `${img.name}.${ext}`), type, 0.9);
      draw();
      body = [
        num('img-scale', t('imgSize'), 100, 10, 200), num('img-bright', t('imgBright'), 100, 30, 200), num('img-contrast', t('imgContrast'), 100, 30, 250), num('img-gray', t('imgGray'), 0, 0, 100),
        h('div', { class: 'row' }, button(t('imgRotate'), () => { drafts.set('img-turn', (Number(drafts.get('img-turn') ?? 0) + 1) % 4); render(); }),
          button('PNG', out('image/png', 'png'), 'primary'), button('JPG', out('image/jpeg', 'jpg')), button('WebP', out('image/webp', 'webp')),
          getState().packs.some((p) => p.id === 'upscale' && p.installed) && button(t('imgUpscale'), () => {
            if (canvas.width * canvas.height > 1_000_000) return alert(t('imgTooBig'));
            canvas.toBlob(async (blob) => {
              local.busy = true; render();
              try { save(await (await post('/api/upscale', blob)).blob(), `${img.name}-x4.png`); } catch (e) { alert(e.message); }
              local.busy = false; render();
            }, 'image/png');
          }),
          getState().packs.some((p) => p.id === 'upscale' && p.installed) && button('كبّر ×16 (للصور الصغيرة)', () => {
            if (canvas.width * canvas.height > 62_500) return alert('×16 للصور لحد 250×250 بس.');
            canvas.toBlob(async (blob) => {
              local.busy = true; render();
              try { const once = await (await post('/api/upscale', blob)).blob(); save(await (await post('/api/upscale', once)).blob(), `${img.name}-x16.png`); } catch (e) { alert(e.message); }
              local.busy = false; render();
            }, 'image/png');
          })),
        local.busy && h('p', { class: 'mute' }, t('loading')),
        canvas,
      ];
    }
    return card(t('imgTitle'), h('p', { class: 'mute' }, t('imgNote')), load, body);
  }

  return { view: () => [sheet(), pdf(), image()] };
}
