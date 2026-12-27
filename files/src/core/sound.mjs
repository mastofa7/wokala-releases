// معمل الصوت بـ FFmpeg على جهازك: تنقية، ومغيّر صوت للتسجيلات، ومؤثرات مولّدة.
import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const FILTERS = {
  studio: ['تنقية وضبط استوديو', 'highpass=f=70,afftdn=nf=-25,acompressor=threshold=-18dB:ratio=3,loudnorm=I=-16:TP=-1.5'],
  noise: ['إزالة ضوضاء بس', 'afftdn=nf=-20:tn=1'],
  clicks: ['شيل الطقطقة وصفير السين', 'adeclick,adeclip,highpass=f=80,deesser,loudnorm=I=-16:TP=-1.5'],
  deep: ['صوت غليظ', 'asetrate=44100*0.8,aresample=44100,atempo=1.25'],
  high: ['صوت رفيع', 'asetrate=44100*1.3,aresample=44100,atempo=0.769'],
  robot: ['صوت آلي', "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75"],
  echo: ['صدى قاعة', 'aecho=0.8:0.88:60|120:0.4|0.25'],
  nosilence: ['قص السكتات الطويلة', 'silenceremove=start_periods=1:start_threshold=-40dB:stop_periods=-1:stop_duration=0.7:stop_threshold=-40dB:stop_silence=0.3'],
  phone: ['صوت تليفون', 'highpass=f=300,lowpass=f=3000'],
};
// مؤثر = مصدر ومرشّحات. الكلمات بتدل على أقرب مؤثر من الوصف.
export const EFFECTS = {
  rain: ['مطر', /مطر|rain/i, 'anoisesrc=color=pink:amplitude=0.5', 'highpass=f=400,lowpass=f=8000'],
  wind: ['رياح', /ريح|رياح|هوا|wind/i, 'anoisesrc=color=brown:amplitude=0.8', 'lowpass=f=600,tremolo=f=0.2:d=0.8'],
  sea: ['موج بحر', /بحر|موج|sea|wave/i, 'anoisesrc=color=brown:amplitude=0.9', 'lowpass=f=900,tremolo=f=0.12:d=0.95'],
  bell: ['جرس', /جرس|تنبيه|bell/i, 'sine=frequency=880', 'aecho=0.8:0.9:40|80:0.5|0.3,afade=t=out:st=0.2:d=1.5'],
  beep: ['صفارة', /صفار|بيب|beep/i, 'sine=frequency=1200', 'tremolo=f=4:d=1'],
  heart: ['دقات قلب', /قلب|دق|heart/i, 'sine=frequency=55', 'tremolo=f=1.2:d=1,volume=3'],
  whoosh: ['انتقال سريع', /انتقال|سووش|whoosh/i, 'anoisesrc=color=white:amplitude=0.6', 'bandpass=f=1500:w=1200,afade=t=in:d=0.5,afade=t=out:st=0.5:d=0.6'],
};

export function findFfmpeg(packs) {
  if (packs?.installed('video-tools')) {
    const dir = packs.dir('video-tools');
    return join(dir, readdirSync(dir).find((n) => n.startsWith('ffmpeg-')), 'bin', 'ffmpeg.exe');
  }
  return ['C:\\MediaTools\\ffmpeg\\bin\\ffmpeg.exe', 'C:\\MediaTools\\ffmpeg\\ffmpeg.exe'].find(existsSync) ?? 'ffmpeg';
}

const run = (bin, args) => new Promise((resolve, reject) => execFile(bin, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true, timeout: 600_000, maxBuffer: 1 << 20 },
  (e) => (e ? reject(new Error(e.code === 'ENOENT' ? 'نزّل مكتبة «الفيديو والصوت» من «المكتبات» الأول.' : 'الصوت ما اتعالجش. اتأكد إن الملف صوت سليم.')) : resolve())));

export async function filterAudio(packs, input, output, filter) {
  if (!Object.hasOwn(FILTERS, filter)) throw new Error('اختار المعالجة.');
  await run(findFfmpeg(packs), ['-i', input, '-vn', '-ar', '44100', '-af', FILTERS[filter][1], '-ar', '44100', output]);
}

export async function effect(packs, output, description, seconds) {
  const found = Object.values(EFFECTS).find(([name, words]) => words.test(String(description ?? '')) || name === description);
  if (!found) throw new Error(`المؤثرات الموجودة: ${Object.values(EFFECTS).map((e) => e[0]).join('، ')}.`);
  const length = Math.min(Math.max(Number(seconds) || 4, 1), 60);
  await run(findFfmpeg(packs), ['-f', 'lavfi', '-i', found[2], '-t', String(length), '-af', found[3], output]);
}
