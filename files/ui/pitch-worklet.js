// تغيير طبقة الصوت لحظيًا: رأسين قراءة على خط تأخير.
class Pitch extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'ratio', defaultValue: 1, minValue: 0.5, maxValue: 2 }, { name: 'robot', defaultValue: 0 }]; }
  constructor() { super(); this.buf = new Float32Array(8192); this.w = 0; this.phase = 0; this.t = 0; }
  process(inputs, outputs, p) {
    const input = inputs[0][0]; const out = outputs[0][0];
    if (!input || !out) return true;
    const ratio = p.ratio[0]; const size = 2048;
    for (let i = 0; i < out.length; i++) {
      this.buf[this.w] = input[i];
      let v = input[i];
      if (ratio !== 1) {
        this.phase = (this.phase + (1 - ratio) / size + 1) % 1;
        v = 0;
        for (const offset of [0, 0.5]) {
          const ph = (this.phase + offset) % 1;
          const r = (this.w - ph * size + 8192) % 8192;
          const a = Math.floor(r);
          v += (this.buf[a] + (this.buf[(a + 1) % 8192] - this.buf[a]) * (r - a)) * Math.sin(Math.PI * ph) ** 2;
        }
      }
      if (p.robot[0]) v *= Math.sign(Math.sin((2 * Math.PI * 60 * this.t++) / sampleRate));
      for (const channel of outputs[0]) channel[i] = v;
      this.w = (this.w + 1) % 8192;
    }
    return true;
  }
}
registerProcessor('wokala-pitch', Pitch);
