// مجسمات من وصف: العقل بيركّبها من أشكال أساسية، وبتتعرض وتتصدّر STL للطباعة أو OBJ بالألوان.
const KINDS = ['box', 'cylinder', 'cone', 'sphere'];
const clamp = (v, min, max, fallback) => (Number.isFinite(Number(v)) ? Math.min(Math.max(Number(v), min), max) : fallback);
const vec = (v, min, max, fallback) => [0, 1, 2].map((i) => clamp(v?.[i], min, max, fallback));

export function cleanShapes(spec) {
  const parts = [].concat(spec?.parts ?? []).slice(0, 80).map((p) => ({
    kind: KINDS.includes(p?.kind) ? p.kind : 'box', at: vec(p?.at, -100, 100, 0), size: vec(p?.size, 0.05, 100, 1),
    turn: vec(p?.turn, -360, 360, 0), color: /^#[0-9a-f]{6}$/i.test(p?.color) ? p.color : '#b0b0b0',
  }));
  if (!parts.length) throw new Error('الوصف مطلعش أشكال.');
  return { name: String(spec?.name ?? 'مجسم').slice(0, 60), parts };
}

export const SHAPES_ASK = (text) => `ابني مجسم ثلاثي الأبعاد من أشكال أساسية للوصف ده: ${text}\nالمحور y لفوق. رد بكتلة واحدة \`\`\`wokala-3d فيها JSON: {"name":"..","parts":[{"kind":"box|cylinder|cone|sphere","at":[x,y,z],"size":[عرض,ارتفاع,عمق],"turn":[درجات x,y,z],"color":"#rrggbb"}]}. لحد 80 جزء.`;
