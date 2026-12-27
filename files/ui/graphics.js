// ألوان متناسقة، وتحويل صورة نقطية لرسم متجهي SVG (للشعارات والرسوم قليلة الألوان).
const hex = ([r, g, b]) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

function toHsl(color) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const l = (max + min) / 2; const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const hue = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hue * 60, s, l];
}
function fromHsl(hue, s, l) {
  const f = (n) => { const k = (n + (((hue % 360) + 360) % 360) / 30) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  return hex([f(0), f(8), f(4)]);
}

export function palettes(color) {
  const [hue, s, l] = toHsl(color);
  return {
    'درجات': [0.2, 0.35, 0.5, 0.65, 0.85].map((x) => fromHsl(hue, s, x)),
    'متجاورة': [-60, -30, 0, 30, 60].map((d) => fromHsl(hue + d, s, l)),
    'متقابلة': [0, 180].flatMap((d) => [fromHsl(hue + d, s, l), fromHsl(hue + d, s, Math.min(0.9, l + 0.25))]),
    'ثلاثية': [0, 120, 240].map((d) => fromHsl(hue + d, s, l)),
  };
}

// تقليل الألوان: أكتر الألوان تكرارًا بعد تقريبها، وكل نقطة لأقرب لون.
export function quantize(data, colors = 8) {
  const counts = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const palette = [];
  for (const [key] of [...counts].sort((a, b) => b[1] - a[1])) {
    const c = [(key >> 8) * 17, ((key >> 4) & 15) * 17, (key & 15) * 17];
    if (palette.every((p) => Math.abs(p[0] - c[0]) + Math.abs(p[1] - c[1]) + Math.abs(p[2] - c[2]) > 48)) palette.push(c);
    if (palette.length >= colors) break;
  }
  const index = new Int16Array(data.length / 4).fill(-1);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    let best = 0; let dist = Infinity;
    palette.forEach((p, n) => { const d = (p[0] - data[i]) ** 2 + (p[1] - data[i + 1]) ** 2 + (p[2] - data[i + 2]) ** 2; if (d < dist) { dist = d; best = n; } });
    index[i / 4] = best;
  }
  return { palette, index };
}

// تبسيط الخط: نشيل النقط اللي قريبة من المستقيم الواصل.
function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points.at(-1)];
  let far = 0; let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d = length ? Math.abs((b[0] - a[0]) * (a[1] - y) - (a[0] - x) * (b[1] - a[1])) / length : Math.hypot(x - a[0], y - a[1]);
    if (d > far) { far = d; at = i; }
  }
  return far > tolerance ? [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)] : [a, b];
}

export function traceSvg(data, width, height, { colors = 8, tolerance = 0.9 } = {}) {
  const { palette, index } = quantize(data, colors);
  const paths = palette.map((color, n) => {
    const inside = (x, y) => x >= 0 && y >= 0 && x < width && y < height && index[y * width + x] === n;
    // حواف كل منطقة، باتجاه واحد، وبعدين نوصلها في حلقات.
    const next = new Map();
    const edge = (x0, y0, x1, y1) => { const k = `${x0},${y0}`; next.set(k, [...(next.get(k) ?? []), [x1, y1]]); };
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (!inside(x, y)) continue;
      if (!inside(x, y - 1)) edge(x, y, x + 1, y);
      if (!inside(x + 1, y)) edge(x + 1, y, x + 1, y + 1);
      if (!inside(x, y + 1)) edge(x + 1, y + 1, x, y + 1);
      if (!inside(x - 1, y)) edge(x, y + 1, x, y);
    }
    let d = '';
    for (const [start, targets] of next) {
      while (targets.length) {
        const first = start.split(',').map(Number);
        const loop = [first];
        let point = targets.pop();
        while (point && `${point}` !== start) { loop.push(point); point = next.get(`${point}`)?.pop(); }
        if (loop.length < 3) continue;
        const half = loop.length >> 1;
        const shape = [...simplify(loop.slice(0, half + 1), tolerance).slice(0, -1), ...simplify([...loop.slice(half), first], tolerance).slice(0, -1)];
        if (shape.length > 2) d += `M${shape.join('L')}Z`;
      }
    }
    return d && `<path fill="${hex(color)}" fill-rule="evenodd" d="${d}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${paths.join('')}</svg>`;
}
