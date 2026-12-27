// شاشتا «المكتبات» و«الصوت».
import { h } from './dom.js';
import { sayScore } from './daily-core.js';

const mb = (bytes) => `${Math.round(bytes / 1024 ** 2)} MB`;

export function createPackViews({ t, act, render, field, button, card, getState, drafts, token }) {
  let audio = null;
  let recorder = null;
  let said = null;
  async function practise() {
    if (recorder) { recorder.stop(); return; }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach((track) => track.stop());
      recorder = null; render();
      try { said = sayScore(drafts.get('say-text'), (await (await send('/api/dictate', new Blob(chunks))).json()).text); render(); }
      catch (e) { alert(e.message); }
    };
    recorder.start(); render();
  }
  const failLine = (state) => state.packState.failure && h('p', { class: 'warnline' }, state.packState.failure.message);

  function packs() {
    const state = getState();
    const d = state.packState.download;
    return [
      h('p', { class: 'mute' }, t('packsNote')),
      failLine(state),
      ...state.packs.map((p) => card(p.name,
        h('p', {}, p.enables),
        h('div', { class: 'row' }, h('span', { class: 'pill' }, mb(p.size)), h('span', { class: 'pill' }, p.license), p.installed && h('span', { class: 'pill done' }, t('installed'))),
        d?.id === p.id
          ? h('div', {}, h('progress', { max: d.total, value: d.done }), h('div', { class: 'row' }, h('span', {}, `${mb(d.done)} / ${mb(d.total)}`), button(t('cancel'), () => act('pack.cancel', {}))))
          : h('div', { class: 'row' }, p.installed
            ? button(t('remove'), () => { if (confirm(t('confirmPack'))) act('pack.remove', { id: p.id }); })
            : button(t('download'), () => act('pack.install', { id: p.id }), 'primary')))),
      card(t('notHereTitle'), h('ul', {}, state.notHere.map(([what, why]) => h('li', {}, h('strong', {}, what), ': ', why)))),
    ];
  }

  async function send(url, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'x-ui-token': token }, body });
    if (!res.ok) throw new Error((await res.json()).error);
    return res;
  }

  function voice() {
    const state = getState();
    const has = (id) => state.packs.find((p) => p.id === id)?.installed;
    const job = state.packState.stt;
    const pick = h('input', {
      type: 'file', accept: has('video-tools') ? 'video/*,audio/*' : '.wav,.mp3,.flac,.ogg', class: 'hidden',
      onchange: async (e) => {
        const file = e.target.files[0];
        try { await send(`/api/audio?name=${encodeURIComponent(file.name)}`, file); render(); } catch (err) { alert(err.message); }
      },
    });
    const video = h('input', {
      type: 'file', accept: 'video/*,audio/*', class: 'hidden',
      onchange: async (e) => {
        const file = e.target.files[0];
        try {
          const res = await send(`/api/audio?extract=1&name=${encodeURIComponent(file.name)}&clean=${drafts.get('au-clean') ? 1 : 0}&speed=${drafts.get('au-speed') ?? 1}`, file);
          const url = URL.createObjectURL(await res.blob());
          h('a', { href: url, download: `${file.name.replace(/\.[^.]+$/, '')}.mp3` }).click();
        } catch (err) { alert(err.message); }
      },
    });
    const box = field('tts', 'textarea', { rows: 5, placeholder: t('ttsHint') });
    const say = async () => {
      try {
        const res = await send('/api/tts', JSON.stringify({ text: box.value }));
        if (audio) URL.revokeObjectURL(audio);
        audio = URL.createObjectURL(await res.blob());
        render();
      } catch (err) { alert(err.message); }
    };
    return [
      failLine(state),
      card('تمرين نطق', h('p', { class: 'mute' }, 'اكتب جملة، وسجّلها بصوتك. البرنامج يحوّلها نص على جهازك ويقولك أنهي كلمة ما وصلتش. ده مش تقييم مخارج.'),
        !(has('voice-stt') && has('video-tools')) ? h('p', { class: 'warnline' }, 'محتاج مكتبتي «تفريغ الصوت» و«الفيديو والصوت».')
          : [field('say-text', 'textarea', { rows: 2 }), button(recorder ? 'خلصت التسجيل' : 'سجّل', () => practise().catch((e) => alert(e.message)), 'primary'),
            said && h('div', {}, h('p', {}, `وصل ${said.score}% من الكلمات.`), h('p', {}, said.words.map((x) => h('span', { class: x.ok ? 'pill done' : 'pill warn' }, x.w))), h('p', { class: 'mute' }, `اللي اتسمع: ${said.heard}`))]),
      card(t('sttTitle'), h('p', { class: 'mute' }, t('sttNote')),
        !has('voice-stt') ? h('p', { class: 'warnline' }, t('needPack'))
          : job ? h('div', {}, h('p', {}, job.name), h('progress', { max: 100, value: job.progress }), h('div', { class: 'row' }, h('span', {}, `${job.progress}%`), button(t('cancel'), () => act('pack.cancel', {}))))
            : h('div', { class: 'row' }, button(t('pickAudio'), () => pick.click(), 'primary'), pick)),
      has('video-tools') && card(t('extractTitle'), h('p', { class: 'mute' }, t('extractNote')),
        h('div', { class: 'row' },
          h('label', {}, h('input', { type: 'checkbox', checked: drafts.get('au-clean') ?? false, onchange: (e) => drafts.set('au-clean', e.target.checked) }), ' ', t('audioClean')),
          h('label', {}, t('audioSpeed'), (() => { const el = h('select', { class: 'narrow', onchange: (e) => drafts.set('au-speed', e.target.value) }, ['0.75', '1', '1.25', '1.5', '2'].map((v) => h('option', { value: v }, `${v}×`))); el.value = drafts.get('au-speed') ?? '1'; return el; })()),
          button(t('pickVideo'), () => video.click()), video)),
      card(t('ttsTitle'), h('p', { class: 'mute' }, t('ttsNote')),
        !has('voice-tts') ? h('p', { class: 'warnline' }, t('needPack'))
          : h('div', {}, box, h('div', { class: 'row' }, button(t('speak'), say, 'primary'), audio && h('a', { href: audio, download: 'كلام.wav' }, t('saveAudio'))),
            audio && h('audio', { controls: true, src: audio }))),
    ];
  }

  return { packs, voice };
}
