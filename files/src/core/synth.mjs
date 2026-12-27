// مولّد مؤثرات: العقل بيوصف المؤثر طبقات (أرقام بس)، وإحنا بنولّد الموجة بنفسنا. مفيش نص منه بيتنفذ.
const RATE = 22050;
const WAVES = ['sine', 'square', 'saw', 'triangle', 'noise'];
const clamp = (v, min, max, fallback) => (Number.isFinite(Number(v)) ? Math.min(Math.max(Number(v), min), max) : fallback);

export function cleanLayers(spec) {
  const layers = [].concat(spec?.layers ?? []).slice(0, 8).map((l) => ({
    wave: WAVES.includes(l?.wave) ? l.wave : 'sine',
    from: clamp(l?.from, 20, 8000, 440), to: clamp(l?.to ?? l?.from, 20, 8000, 440),
    start: clamp(l?.start, 0, 20, 0), length: clamp(l?.length, 0.02, 20, 1),
    volume: clamp(l?.volume, 0, 1, 0.5), attack: clamp(l?.attack, 0, 5, 0.01), release: clamp(l?.release, 0, 5, 0.1),
    pulse: clamp(l?.pulse, 0, 40, 0), smooth: clamp(l?.smooth, 0, 0.99, 0),
  }));
  if (!layers.length) throw new Error('الوصف مطلعش طبقات صوت.');
  return layers;
}

export function renderWav(spec) {
  const layers = cleanLayers(spec);
  const total = Math.ceil(Math.min(Math.max(...layers.map((l) => l.start + l.length)), 30) * RATE);
  const mix = new Float32Array(total);
  let seed = 12345;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 1073741824 - 1; };
  for (const l of layers) {
    let phase = 0; let last = 0;
    const n = Math.floor(l.length * RATE);
    for (let i = 0; i < n; i++) {
      const at = Math.floor(l.start * RATE) + i;
      if (at >= total) break;
      const time = i / RATE;
      phase = (phase + (l.from + (l.to - l.from) * (i / n)) / RATE) % 1;
      let v = l.wave === 'sine' ? Math.sin(phase * 2 * Math.PI) : l.wave === 'square' ? (phase < 0.5 ? 1 : -1)
        : l.wave === 'saw' ? phase * 2 - 1 : l.wave === 'triangle' ? 1 - 4 * Math.abs(phase - 0.5) : random();
      last = last * l.smooth + v * (1 - l.smooth); v = last;
      const env = Math.min(1, l.attack ? time / l.attack : 1, l.release ? (l.length - time) / l.release : 1);
      const beat = l.pulse ? (Math.sin(time * l.pulse * 2 * Math.PI) > 0 ? 1 : 0.1) : 1;
      mix[at] += v * Math.max(env, 0) * beat * l.volume;
    }
  }
  const peak = mix.reduce((m, v) => Math.max(m, Math.abs(v)), 1);
  const wav = Buffer.alloc(44 + total * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + total * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(total * 2, 40);
  for (let i = 0; i < total; i++) wav.writeInt16LE(Math.round((mix[i] / peak) * 30000), 44 + i * 2);
  return wav;
}

export const SFX_ASK = (text) => `صمّم المؤثر الصوتي ده: ${text}\nرد بكتلة واحدة \`\`\`wokala-sfx فيها JSON: {"layers":[{"wave":"sine|square|saw|triangle|noise","from":هرتز,"to":هرتز,"start":ثانية,"length":ثانية,"volume":0..1,"attack":ثانية,"release":ثانية,"pulse":نبضات في الثانية,"smooth":0..0.99}]}. من 1 لـ8 طبقات.`;
export const block = (text, tag) => {
  const found = String(text ?? '').match(new RegExp(`\`\`\`${tag}\\n([\\s\\S]*?)\`\`\``))?.[1];
  try { return found ? JSON.parse(found) : null; } catch { return null; }
};
