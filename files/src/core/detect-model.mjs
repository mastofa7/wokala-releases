// النموذج المتدرّب: نفس استخراج الملامح في التدريب والفحص.
import { readFileSync, existsSync } from 'node:fs';
import { normalize } from '../../detector/normalize.mjs';

export const DIMS = 1 << 18;
const DIR = new URL('../../assets/detector/', import.meta.url);

export function features(text) {
  const s = ` ${normalize(text)} `;
  const counts = new Map();
  const add = (from, to) => {
    let h = 2166136261;
    for (let i = from; i < to; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    const k = (h >>> 0) % DIMS;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  };
  for (const n of [3, 4]) for (let i = 0; i + n <= s.length; i++) add(i, i + n);
  let norm = 0;
  for (const [k, v] of counts) { const x = Math.sqrt(v); counts.set(k, x); norm += x * x; }
  norm = Math.sqrt(norm) || 1;
  return [...counts].map(([k, v]) => [k, v / norm]);
}

let model = null;
export function loadModel() {
  if (model || !existsSync(new URL('model.bin', DIR))) return model;
  const bytes = readFileSync(new URL('model.bin', DIR));
  model = { weights: new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4), ...JSON.parse(readFileSync(new URL('model.json', DIR), 'utf8')) };
  return model;
}

// متوسط احتمال المقاطع (كل مقطع زي مقاطع التدريب).
export function score(text) {
  const m = loadModel();
  const words = String(text).split(/\s+/).filter(Boolean);
  if (!m || words.length < 60) return null;
  const parts = [];
  for (let i = 0; i < words.length && parts.length < 40; i += 200) if (words.length - i >= 60 || !parts.length) parts.push(words.slice(i, i + 250).join(' '));
  const probs = parts.map((p) => { let z = m.bias; for (const [k, v] of features(p)) z += m.weights[k] * v; return 1 / (1 + Math.exp(-z)); });
  return { probability: Math.round((probs.reduce((a, b) => a + b, 0) / probs.length) * 100), report: m.report };
}
