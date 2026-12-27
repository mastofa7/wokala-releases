// المكتبات الإضافية: تنزيل من المصدر الرسمي، وفحص البصمة، وشغل فعلي. مفيش مكتبة بتتعرض من غير ميزة بتستعملها.
import { mkdirSync, existsSync, readdirSync, createWriteStream, createReadStream, renameSync, rmSync, readFileSync, writeFileSync, statfsSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { join, relative } from 'node:path';

const HF = 'https://huggingface.co';
export const PACKS = [
  {
    id: 'voice-stt', name: 'تفريغ الصوت (whisper.cpp)', license: 'MIT',
    enables: 'يحوّل دروسك ومحاضراتك (mp3 وwav وogg وflac) لنص، على جهازك.',
    files: [
      { url: 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip', sha256: 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b', size: 9_168_428, name: 'whisper.zip', unzip: true },
      // النموذج الأصغر احتياطي لما الرام ماتكفيش للأدق.
      { url: `${HF}/ggerganov/whisper.cpp/resolve/main/ggml-base.bin`, sha256: '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe', size: 147_951_465, name: 'ggml-base.bin' },
      { url: `${HF}/ggerganov/whisper.cpp/resolve/main/ggml-small.bin`, sha256: '1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b', size: 487_601_967, name: 'ggml-small.bin' },
    ],
  },
  {
    id: 'voice-tts', name: 'النطق (Piper، صوت عربي)', license: 'MIT + صوت kareem',
    enables: 'يقرا أي نص بصوت عربي ويحفظه wav. (ده مش صوت «Mostafa».)',
    files: [
      { url: 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip', sha256: 'f3c58906402b24f3a96d92145f58acba6d86c9b5db896d207f78dc80811efcea', size: 22_477_236, name: 'piper.zip', unzip: true },
      { url: `${HF}/rhasspy/piper-voices/resolve/v1.0.0/ar/ar_JO/kareem/medium/ar_JO-kareem-medium.onnx`, sha256: '9e95cab07b679da603bba17c4dec7ab3111320571964ee95c0379603c086491e', size: 63_201_294, name: 'voice.onnx' },
      { url: `${HF}/rhasspy/piper-voices/resolve/v1.0.0/ar/ar_JO/kareem/medium/ar_JO-kareem-medium.onnx.json`, sha256: 'ea6d9b9d9076dbdb6bf5c98c6a141ef154959d2359709b37855727964e7d6c4d', size: 5024, name: 'voice.onnx.json' },
    ],
  },
  {
    id: 'video-tools', name: 'الفيديو والصوت (FFmpeg)', license: 'GPL (برنامج منفصل)',
    enables: 'يفرّغ الفيديو ورسايل الصوت (mp4 وm4a وopus وغيرهم)، ويطلّع الصوت من أي فيديو.',
    files: [
      { url: 'https://github.com/GyanD/codexffmpeg/releases/download/2026-12-24-git-2e805fa820/ffmpeg-2026-12-24-git-2e805fa820-essentials_build.zip', sha256: '4da0bc2380c9dab04bfb6b0c9c2cf4a5fd36a6b79b2282c404416c75559efbc9', size: 124_596_601, name: 'ffmpeg.zip', unzip: true },
    ],
  },
  {
    id: 'local-llm', name: 'العقل المحلي (llama.cpp + Qwen 1.5B)', license: 'MIT + Apache-2.0',
    enables: 'مهام بسيطة من غير نت ومن غير ما أي نص يخرج من جهازك. أضعف بكتير من العقول التانية، وبطيء.',
    files: [
      { url: 'https://github.com/ggml-org/llama.cpp/releases/download/b13689/llama-b13689-bin-win-cpu-x64.zip', sha256: '31a6fbf02585597785f319d1b2a2a28e23af658fb9e9bd67637d7ce36463ed03', size: 27_771_354, name: 'llama.zip', unzip: true },
      { url: `${HF}/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf`, sha256: '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e', size: 1_117_320_736, name: 'model.gguf' },
    ],
  },
  {
    id: 'upscale', name: 'تكبير وتحسين الصور (Real-ESRGAN)', license: 'MIT (الأداة) + BSD-3 (النموذج)',
    enables: 'يكبّر صورة صغيرة أو ضعيفة 4 مرات. على كارت الشاشة المدمج بياخد وقت.',
    files: [
      { url: 'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip', sha256: 'abc02804e17982a3be33675e4d471e91ea374e65b70167abc09e31acb412802d', size: 45_474_481, name: 'esrgan.zip', unzip: true },
    ],
  },
];

// اللي كان في المشروع القديم ومش هيتعمل على الجهاز ده، بسببه. معلومة بس، من غير أزرار.
export const NOT_HERE = [
  ['توليد الصور والبانوراما محليًا', 'محتاج كارت شاشة منفصل بذاكرة 6 جيجا على الأقل.'],
  ['توليد الموسيقى، وفصل الغناء عن الآلات', 'محتاج Python وPyTorch ورام أكتر من المتاح.'],
  ['توليد مجسمات ومسح ثلاثي الأبعاد من الصور', 'محتاج كارت شاشة NVIDIA.'],
  ['كشف التزييف العميق، والتقاط الحركة، وتتبع الوجه', 'النماذج المحلية المتاحة مش موثوقة كفاية على الجهاز ده.'],
  ['البيئة المعزولة، والطرفية، والتحكم في سطح المكتب والمتصفح', 'مؤجلة: تشغيل وكيل يتحكم في جهازك محتاج عزل على مستوى النظام الأول.'],
  ['محرك ترجمة منفصل', 'الترجمة بتتعمل بالفريق أو بالعقل المحلي.'],
  ['جسر MQTT ومحرك الشطرنج ومحلل بايثون', 'مش داخلين في شغلك، ومفيش أجهزة أو أدوات محتاجاهم.'],
  ['نفق الاتصال من بره البيت', 'بيعرّض جهازك للنت، ومؤجل لحد ما تقرر.'],
];

// اللي whisper بيقراه لوحده، واللي محتاج مكتبة الفيديو تحوّله الأول.
export const AUDIO = ['.wav', '.mp3', '.flac', '.ogg'];
export const MEDIA = [...AUDIO, '.m4a', '.opus', '.aac', '.wma', '.mp4', '.mkv', '.mov', '.avi', '.webm'];
const exec = promisify(execFile);

export async function sha256(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

export function createPacks(store, changed = () => {}, { catalog = PACKS, fetchFn = fetch } = {}) {
  const root = join(store.dir, 'packs');
  mkdirSync(root, { recursive: true });
  let download = null; let stt = null; let failure = null;
  const find = (id) => catalog.find((p) => p.id === id) ?? (() => { throw new Error('المكتبة دي مش معروفة.'); })();
  const dirOf = (id) => join(root, id);
  const installed = (id) => existsSync(join(dirOf(id), 'ready'));
  const need = (id) => { if (!installed(id)) throw new Error(`نزّل «${find(id).name}» من «المكتبات» الأول.`); return dirOf(id); };

  async function fetchFile(file, dir, signal) {
    const path = join(dir, file.name);
    if (existsSync(path) && file.sha256 && await sha256(path) === file.sha256) { download.done += file.size; return path; }
    const res = await fetchFn(file.url, { signal });
    if (!res.ok) throw new Error(`التنزيل فشل (${res.status}).`);
    let last = 0;
    const count = new Transform({ transform(c, _, cb) { download.done += c.length; if (Date.now() - last > 700) { last = Date.now(); changed(); } cb(null, c); } });
    await pipeline(Readable.fromWeb(res.body), count, createWriteStream(`${path}.part`), { signal });
    // البصمة المثبتة هي الضمان. ولو مفيش بصمة منشورة، على الأقل الحجم لازم يطابق.
    const got = await sha256(`${path}.part`);
    const bad = file.sha256 ? got !== file.sha256 : readFileSync(`${path}.part`).length !== file.size;
    if (bad) { rmSync(`${path}.part`); throw new Error(`بصمة «${file.name}» مش مطابقة، فاتمسح.`); }
    renameSync(`${path}.part`, path);
    return path;
  }

  return {
    installed,
    dir: dirOf,
    list: () => catalog.map((p) => ({ id: p.id, name: p.name, enables: p.enables, license: p.license, size: p.files.reduce((n, f) => n + f.size, 0), installed: installed(p.id) })),
    state: () => ({ download: download && { id: download.id, done: download.done, total: download.total }, stt: stt && { progress: stt.progress, name: stt.name }, failure }),
    install(id) {
      const pack = find(id);
      if (download) throw new Error('فيه تنزيل شغال، استنى.');
      const total = pack.files.reduce((n, f) => n + f.size, 0);
      const disk = statfsSync(root);
      if (disk.bavail * disk.bsize < total * 2 + 2 * 1024 ** 3) throw new Error('المساحة الفاضية مش كفاية.');
      const controller = new AbortController();
      const mine = download = { id, done: 0, total, controller };
      failure = null;
      changed();
      mine.promise = (async () => {
        const dir = dirOf(id);
        mkdirSync(dir, { recursive: true });
        try {
          for (const file of pack.files) {
            const path = await fetchFile(file, dir, controller.signal);
            // tar بتاع ويندوز بيفك zip. المسار الكامل عشان tar بتاع Git مابيعرفش.
            if (file.unzip) { await exec(join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', file.name], { cwd: dir, windowsHide: true }); rmSync(path); }
          }
          writeFileSync(join(dir, 'ready'), new Date().toISOString());
          store.audit('pack_installed', { pack: id });
        } catch (e) {
          failure = { id, message: controller.signal.aborted ? 'اتلغى التنزيل.' : e.message };
          store.audit('pack_error', { pack: id, error: e.message });
        } finally { download = null; changed(); }
      })();
      return mine.promise;
    },
    cancel() { download?.controller.abort(); if (stt) { stt.stopped = true; stt.child?.kill(); } },
    remove(id) {
      find(id);
      if (download?.id === id || (stt && id === 'voice-stt')) throw new Error('المكتبة شغالة دلوقتي.');
      rmSync(dirOf(id), { recursive: true, force: true });
      store.audit('pack_removed', { pack: id }); changed();
    },
    // تحويل أي صوت أو فيديو. format: wav للتفريغ، أو mp3 للحفظ.
    // clean: يشيل السكتات الطويلة ويقلل الدوشة. speed: يسرّع أو يبطّأ من غير ما يغيّر طبقة الصوت.
    convert(input, output, { clean = false, speed = 1 } = {}) {
      const dir = need('video-tools');
      const build = readdirSync(dir).find((n) => n.startsWith('ffmpeg-'));
      const rate = Math.min(Math.max(Number(speed) || 1, 0.5), 2);
      const filters = [clean && 'highpass=f=80,afftdn=nr=12,silenceremove=stop_periods=-1:stop_duration=1:stop_threshold=-40dB', rate !== 1 && `atempo=${rate}`].filter(Boolean);
      const args = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file', '-y', '-i', input, '-vn', ...(filters.length ? ['-af', filters.join(',')] : []),
        ...(output.endsWith('.wav') ? ['-ar', '16000', '-ac', '1'] : ['-b:a', '128k']), output];
      return exec(join(dir, build, 'bin', 'ffmpeg.exe'), args, { windowsHide: true, timeout: 1_800_000, maxBuffer: 1 << 20 })
        .catch((e) => { throw new Error(`التحويل فشل: ${String(e.stderr || e.message).slice(-200)}`); });
    },
    // يسيب المقاطع المطلوبة بس ويلزقها. ranges: [[من, إلى]] بالثواني.
    cut(input, output, ranges) {
      const dir = need('video-tools');
      const build = readdirSync(dir).find((n) => n.startsWith('ffmpeg-'));
      const keep = ranges.map(([a, b]) => `between(t,${Number(a).toFixed(3)},${Number(b).toFixed(3)})`).join('+');
      if (!keep) throw new Error('مفيش مقاطع تتصدر.');
      const video = output.endsWith('.mp4');
      const args = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file', '-y', '-i', input,
        ...(video ? ['-vf', `select='${keep}',setpts=N/FRAME_RATE/TB`, '-preset', 'veryfast', '-pix_fmt', 'yuv420p'] : ['-vn']),
        '-af', `aselect='${keep}',asetpts=N/SR/TB`, output];
      return exec(join(dir, build, 'bin', 'ffmpeg.exe'), args, { windowsHide: true, timeout: 3_600_000, maxBuffer: 1 << 20 })
        .catch((e) => { throw new Error(`القص فشل: ${String(e.stderr || e.message).slice(-200)}`); });
    },
    // شرايح: صورة وصوت لكل شريحة، وبعدين تتلزق في فيديو واحد.
    async slides(dirPath, count) {
      const dir = need('video-tools');
      const ff = join(dir, readdirSync(dir).find((n) => n.startsWith('ffmpeg-')), 'bin', 'ffmpeg.exe');
      const run = (args) => exec(ff, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file', '-y', ...args], { cwd: dirPath, windowsHide: true, timeout: 1_800_000, maxBuffer: 1 << 20 })
        .catch((e) => { throw new Error(`عمل الفيديو فشل: ${String(e.stderr || e.message).slice(-200)}`); });
      for (let i = 0; i < count; i++) await run(['-loop', '1', '-i', `${i}.png`, '-i', `${i}.wav`, '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-r', '10', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '44100', '-ac', '1', '-shortest', `${i}.mp4`]);
      writeFileSync(join(dirPath, 'list.txt'), Array.from({ length: count }, (_, i) => `file '${i}.mp4'`).join('\n'));
      await run(['-f', 'concat', '-safe', '0', '-i', 'list.txt', '-c', 'copy', 'out.mp4']);
      return join(dirPath, 'out.mp4');
    },
    async upscale(input, output) {
      const dir = need('upscale');
      await exec(join(dir, 'realesrgan-ncnn-vulkan.exe'), ['-i', input, '-o', output, '-n', 'realesrgan-x4plus', '-t', '128'], { cwd: dir, windowsHide: true, timeout: 1_800_000, maxBuffer: 4 << 20 })
        .catch((e) => { throw new Error(`التكبير فشل. ${String(e.stderr || e.message).slice(-200)}`); });
      if (!existsSync(output)) throw new Error('التكبير ماطلعش صورة.');
    },
    get sttBusy() { return Boolean(stt); },
    // input: ملف صوت جوه فولدر المكتبة نفسها. كل المسارات نسبية عشان العربي في اسم الفولدر.
    transcribe(input, name, { srt = false } = {}) {
      const dir = need('voice-stt');
      if (stt) throw new Error('فيه تفريغ شغال، استنى أو وقّفه.');
      const out = `out-${randomBytes(4).toString('hex')}`;
      const mine = stt = { progress: 0, name };
      failure = null;
      changed();
      const run = (model) => new Promise((resolve, reject) => {
        mine.progress = 0;
        const child = spawn(join(dir, 'Release', 'whisper-cli.exe'),
          ['-m', model, '-f', relative(dir, input), '-l', 'ar', '-t', '4', srt ? '-osrt' : '-otxt', '-of', out, '--print-progress'],
          { cwd: dir, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
        mine.child = child;
        let log = '';
        child.stderr.on('data', (c) => {
          log = (log + c).slice(-4000);
          const p = [...String(c).matchAll(/progress\s*=\s*(\d+)%/g)].pop();
          if (p) { mine.progress = Number(p[1]); changed(); }
        });
        child.on('error', reject);
        child.on('close', (code) => {
          const result = join(dir, `${out}.${srt ? 'srt' : 'txt'}`);
          if (code === 0 && existsSync(result)) { const text = readFileSync(result, 'utf8').trim(); rmSync(result); return resolve(text); }
          if (mine.stopped) return reject(new Error('اتوقف التفريغ.'));
          const memory = /failed to allocate|bad alloc|out of memory/i.test(log);
          reject(Object.assign(new Error(memory ? 'الرام مش كفاية للتفريغ. اقفل برامج تقيلة وجرّب تاني.' : `التفريغ فشل (${code}). ${log.slice(-200)}`), { memory }));
        });
      });
      return run('ggml-small.bin').then((text) => ({ text, model: 'small' }))
        .catch(async (e) => { if (!e.memory) throw e; return { text: await run('ggml-base.bin'), model: 'base' }; })
        .finally(() => { stt = null; rmSync(input, { force: true }); changed(); })
        .catch((e) => { failure = { id: 'voice-stt', message: e.message }; changed(); throw e; });
    },
    async speak(text) {
      const dir = need('voice-tts');
      const value = String(text ?? '').trim().slice(0, 5000);
      if (!value) throw new Error('اكتب النص الأول.');
      const out = `say-${randomBytes(4).toString('hex')}.wav`;
      await new Promise((resolve, reject) => {
        // المخارج لازم تكون أنابيب متقرية: الأداة بتقع لو اتقفلت.
        const child = spawn(join(dir, 'piper', 'piper.exe'), ['--model', 'voice.onnx', '--output_file', out], { cwd: dir, windowsHide: true });
        let log = '';
        child.stdout.resume();
        child.stderr.on('data', (c) => { log = (log + c).slice(-1000); });
        const timer = setTimeout(() => child.kill(), 300_000);
        child.on('error', reject);
        child.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(`النطق فشل (${code}). ${log.slice(-200)}`)); });
        child.stdin.end(value.replace(/\s*\n\s*/g, ' . '));
      });
      const wav = readFileSync(join(dir, out));
      rmSync(join(dir, out));
      return wav;
    },
  };
}
