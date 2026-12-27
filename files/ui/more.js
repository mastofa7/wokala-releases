// شاشات: المحادثة، والاستقبال والأعضاء، والمدينة، والخزنة والمزامنة، ومعمل الصوت، وكاشف الكتابة، وذاكرة الشاشة، ومزج الصور.
import { h } from './dom.js';
import { VOICES, startMic, stopMic, micOn, outputs, shapeViewer, startTracker, stopTracker, trackerOn } from './live.js';

export function createMoreViews({ t, state, drafts, field, button, card, act, api, refresh, render, token }) {
  const value = (key) => drafts.get(key) ?? '';
  const clear = (...keys) => () => keys.forEach((k) => drafts.delete(k));
  const run = async (name, body, done) => {
    try { const out = await api(name, body); done?.(out); await refresh(); } catch (e) { alert(e.message); }
  };
  const select = (key, options) => {
    const el = h('select', { class: 'narrow', onchange: (e) => { drafts.set(key, e.target.value); render(); } }, options.map(([v, l]) => h('option', { value: v }, l)));
    el.value = drafts.get(key) ?? options[0]?.[0] ?? '';
    return el;
  };
  const save = (name, data) => {
    const a = h('a', { href: URL.createObjectURL(data), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const filePick = (key, accept) => h('input', { type: 'file', accept, onchange: (e) => { drafts.set(key, e.target.files[0]); render(); } });

  // المحادثة الصوتية: تسجيل، تفريغ على جهازك، إرسال، ولو «رد بصوت» بينطق الرد الجديد.
  async function talk() {
    if (micOn()) { stopMic(); return render(); }
    try {
      await startMic({}, async (blob) => {
        try {
          const res = await fetch('/api/dictate', { method: 'POST', headers: { 'x-ui-token': token }, body: blob });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error);
          if (data.text) await act('chat.send', { text: data.text });
        } catch (e) { alert(e.message); }
      });
      render();
    } catch { alert(t('micDenied')); }
  }
  async function speakReply() {
    const last = state.chat.at(-1);
    if (drafts.get('voice-reply') !== true || last?.role !== 'bot' || last.id <= (drafts.get('spoken') ?? 0)) return;
    drafts.set('spoken', last.id);
    const res = await fetch('/api/tts', { method: 'POST', headers: { 'x-ui-token': token }, body: JSON.stringify({ text: last.text.slice(0, 1500) }) });
    if (res.ok) return void new Audio(URL.createObjectURL(await res.blob())).play();
    const voice = speechSynthesis.getVoices().find((v) => v.lang.startsWith('ar'));
    if (voice) speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(last.text), { voice }));
  }
  function chat() {
    speakReply();
    const who = state.personas.find((p) => p.id === state.persona);
    const last = state.chat.at(-1);
    return [
      card(t('chatWho'), h('p', { class: 'mute' }, t('chatNote')),
        h('div', { class: 'row' }, button(t('chatMe'), () => act('chat.pick', { id: '' }), state.persona ? '' : 'primary'),
          button('الفريق كله', () => act('chat.pick', { id: 'team' }), state.persona === 'team' ? 'primary' : ''),
          ...state.personas.map((p) => button(p.name, () => act('chat.pick', { id: p.id }), p.id === state.persona ? 'primary' : ''))),
        button('ضيف شخصيات جاهزة', () => act('persona.presets', {})),
        h('details', { id: 'persona-edit' }, h('summary', {}, t('chatPersona')),
          field('ps-name', 'input', { placeholder: who?.name ?? t('chatName') }),
          field('ps-style', 'textarea', { rows: 2, placeholder: who?.style ?? t('chatStyle') }),
          field('ps-memory', 'textarea', { rows: 2, placeholder: who?.memory || t('chatMemory') }),
          h('div', { class: 'row' },
            button(t('chatNew'), () => act('persona.save', { name: value('ps-name'), style: value('ps-style'), memory: value('ps-memory') }, clear('ps-name', 'ps-style', 'ps-memory'))),
            who && button(t('chatUpdate'), () => act('persona.save', { id: who.id, name: value('ps-name') || who.name, style: value('ps-style') || who.style, memory: value('ps-memory') || who.memory }, clear('ps-name', 'ps-style', 'ps-memory'))),
            who && button(t('delete'), () => act('persona.remove', { id: who.id }), 'danger')))),
      card(who?.name ?? (state.persona === 'team' ? 'الفريق كله' : t('chat')),
        h('div', { class: 'chat' }, state.chat.map((m) => h('div', { class: `msg ${m.role}` }, m.text, m.channel !== 'app' && h('span', { class: 'mute' }, ` · ${m.channel}`)))),
        last?.role === 'me' && h('p', { class: 'mute' }, t('chatWaiting')),
        field('chat-text', 'textarea', { rows: 2, placeholder: t('chatHint') }),
        h('div', { class: 'row' }, button(t('chatSend'), () => act('chat.send', { text: value('chat-text') }, clear('chat-text')), 'primary'),
          button(t('chatClear'), () => act('chat.clear', {})),
          button(micOn() ? t('voiceStop') : t('voiceTalk'), talk, micOn() ? 'danger' : '')),
        h('label', {}, h('input', { type: 'checkbox', checked: drafts.get('voice-reply') === true, onchange: (e) => { drafts.set('voice-reply', e.target.checked); drafts.set('spoken', state.chat.at(-1)?.id ?? 0); } }), t('voiceReply'))),
    ];
  }

  function club() {
    const d = state.door;
    const links = d.on ? d.addresses.map((ip) => `http://${ip}:${d.port}/`) : [];
    const desk = state.reception;
    return [
      card(t('doorTitle'), h('p', { class: 'mute' }, t('doorNote')),
        h('div', { class: 'row' }, button(d.on ? t('doorClose') : t('doorOpen'), () => act('door.set', { on: !d.on }), d.on ? 'danger' : 'primary'),
          d.on && button(t('doorNew'), () => act('door.set', { on: true, newCode: true }))),
        d.on && h('div', { dir: 'ltr', class: 'text' }, links.join('\n')),
        d.on && h('p', {}, `${t('doorCode')} `, h('code', {}, d.code))),
      card(t('deskTitle'), h('p', { class: 'mute' }, t('deskNote')),
        field('dk-name', 'input', { placeholder: desk.name ?? t('chatName') }), field('dk-hello', 'input', { placeholder: desk.hello || t('deskHello') }),
        field('dk-facts', 'textarea', { rows: 4, placeholder: desk.facts || t('deskFacts') }),
        h('div', { class: 'row' }, button(desk.on ? t('deskClose') : t('deskOpen'), () => act('reception.save', { on: !desk.on, name: value('dk-name') || desk.name, hello: value('dk-hello') || desk.hello, facts: value('dk-facts') || desk.facts }, clear('dk-name', 'dk-hello', 'dk-facts')), 'primary')),
        desk.on && d.on && h('div', { dir: 'ltr', class: 'text' }, links.map((l) => `${l}?desk`).join('\n'))),
      card(t('planTitle'), h('p', { class: 'mute' }, t('planNote')),
        h('div', { class: 'row' }, field('pl-name', 'input', { placeholder: t('planName') }), field('pl-credits', 'input', { type: 'number', placeholder: t('planCredits') }), field('pl-price', 'input', { placeholder: t('planPrice') }),
          button(t('planAdd'), () => act('plan.save', { name: value('pl-name'), credits: value('pl-credits'), price: value('pl-price') }, clear('pl-name', 'pl-credits', 'pl-price')))),
        ...state.plans.map((p) => h('div', { class: 'row' }, h('span', { class: 'text' }, `${p.name}: ${p.credits} ${t('credit')} ${p.price}`), button(t('delete'), () => act('plan.remove', { id: p.id }), 'danger'))),
        state.plans.length > 0 && h('div', { class: 'row' }, field('mb-name', 'input', { placeholder: t('memberName') }), select('mb-plan', state.plans.map((p) => [String(p.id), p.name])),
          button(t('memberAdd'), () => run('member.add', { name: value('mb-name'), planId: value('mb-plan') || state.plans[0].id }, (o) => { drafts.set('mb-key', o.key); drafts.delete('mb-name'); }), 'primary')),
        h('div', { class: 'row' }, field('pay-link', 'input', { dir: 'ltr', placeholder: state.payLink || t('payLink') }), button(t('save'), () => act('paylink.save', { url: value('pay-link') }, clear('pay-link')))),
        value('invoice') && h('div', {}, h('pre', { class: 'text' }, value('invoice')), h('a', { class: 'btn', target: '_blank', rel: 'noreferrer noopener', href: `https://wa.me/?text=${encodeURIComponent(value('invoice'))}` }, t('toWhatsapp'))),
        value('mb-key') && h('p', {}, `${t('memberKey')} `, h('code', { dir: 'ltr' }, value('mb-key'))),
        ...state.members.map((m) => h('div', { class: 'row' }, h('span', { class: 'text' }, `${m.name} (${m.plan}): ${t('used')} ${m.used} · ${t('left')} ${m.left}`),
          button(t('invoice'), () => run('member.invoice', { id: m.id }, (o) => drafts.set('invoice', o.text))),
          button(t('paidDone'), () => { if (confirm(t('paidAsk'))) act('member.paid', { id: m.id }); }),
          button(t('topUp'), () => { const n = prompt(t('planCredits')); if (n) act('member.topup', { id: m.id, credits: n }); }),
          button(m.paused ? t('unpause') : t('pause'), () => act('member.pause', { id: m.id, on: !m.paused })),
          button(t('delete'), () => act('member.remove', { id: m.id }), 'danger')))),
    ];
  }

  function city() {
    const open = state.friends.find((f) => f.name === value('city-open'));
    const jitsi = (room, who) => h('a', { class: 'btn', target: '_blank', rel: 'noreferrer noopener', href: `https://meet.jit.si/${room}#userInfo.displayName=%22${encodeURIComponent(who)}%22` }, t('videoCall'));
    const building = (name, size, mine) => h('button', { type: 'button', class: `building ${mine ? 'mine' : ''}`, style: `height:${90 + Math.min(size, 10) * 14}px`, onclick: () => { drafts.set('city-open', mine ? '' : name); render(); } }, h('span', {}, name), h('em', {}, `${size} 👤`));
    return [
      card(t('cityTitle'), h('p', { class: 'mute' }, t('cityNote')),
        h('div', { class: 'city' }, building(state.officeName, state.agents.length, true), ...state.friends.map((f) => building(f.name, f.agents.length))),
        h('div', { class: 'row' }, field('city-name', 'input', { placeholder: state.officeName }), button(t('save'), () => act('city.name', { name: value('city-name') }, clear('city-name'))),
          button(t('cityExport'), () => run('city.card', {}, (o) => save('wokala-office.json', new Blob([JSON.stringify(o.card)], { type: 'application/json' })))),
          h('label', {}, t('cityImport'), h('input', { type: 'file', accept: '.json', onchange: async (e) => { try { const card = JSON.parse(await e.target.files[0].text()); await act('city.add', { card }); } catch (x) { alert(x.message); } } }))),
        button(t('videoMine'), () => run('city.room', {}, (o) => window.open(`https://meet.jit.si/${o.room}`, '_blank', 'noreferrer,noopener')))),
      card(t('worldTitle'), h('p', { class: 'mute' }, state.door.on ? t('worldNote') : t('worldClosed')),
        state.door.on && h('div', {}, h('div', { dir: 'ltr', class: 'text' }, state.door.addresses.map((ip) => `http://${ip}:${state.door.port}/?visit`).join('\n')), h('p', {}, `${t('visitCode')} `, h('code', {}, state.door.visitCode))),
        !state.door.on && button(t('doorOpen'), () => act('door.set', { on: true }), 'primary')),
      open && card(open.name, h('p', {}, open.agents.join('، ')), h('div', { class: 'row' }, open.url && h('a', { class: 'btn', target: '_blank', rel: 'noreferrer noopener', href: `${open.url}?visit` }, t('visit')), open.room && jitsi(open.room, state.officeName), button(t('delete'), () => act('city.remove', { name: open.name }), 'danger'))),
    ];
  }

  function vault() {
    const rows = value('sc-rows') || [];
    return [
      card(t('vaultTitle'), h('p', { class: 'mute' }, t('vaultNote')),
        h('div', { class: 'row' }, field('vt-name', 'input', { placeholder: t('vaultName') }), field('vt-value', 'input', { type: 'password', dir: 'ltr', autocomplete: 'off', placeholder: t('vaultValue') }),
          button(t('save'), () => act('vault.set', { name: value('vt-name'), value: value('vt-value') }, clear('vt-name', 'vt-value')), 'primary')),
        ...state.vault.filter(Boolean).map((n) => h('div', { class: 'row' }, h('code', {}, `{{سر:${n}}}`), button(t('delete'), () => act('vault.remove', { name: n }), 'danger')))),
      card(t('syncTitle'), h('p', { class: 'mute' }, t('syncNote')),
        field('sy-dir', 'input', { dir: 'ltr', placeholder: state.syncDir || 'G:\\My Drive\\wokala' }), field('sy-pass', 'input', { type: 'password', autocomplete: 'off', placeholder: t('syncPass') }),
        button(t('syncRun'), () => run('sync.run', { dir: value('sy-dir'), password: value('sy-pass') }, (o) => alert(`${t('syncDone')} ${o.added}`)), 'primary')),
      card(t('toolTitle'), h('p', { class: 'mute' }, t('toolNote')),
        field('tl-name', 'input', { placeholder: t('chatName') }), field('tl-command', 'textarea', { rows: 3, dir: 'ltr', placeholder: 'ssh\nuser@host\nollama run llama3' }),
        button(t('save'), () => act('tool.save', { name: value('tl-name'), command: value('tl-command') }, clear('tl-name', 'tl-command')))),
      card(t('trigTitle'), h('p', { class: 'mute' }, t('trigNote')),
        h('div', { class: 'row' }, select('tg-kind', [['file', t('trigFile')], ['page', t('trigPage')], ['task', 'مهمة خلصت']]), field('tg-source', 'input', { dir: 'ltr', placeholder: value('tg-kind') === 'page' ? 'https://' : value('tg-kind') === 'task' ? 'كلمة في أمر المهمة، أو *' : 'D:\\folder' }),
          select('tg-action', state.actions.map((a) => [a.title, a.title])),
          field('tg-prompt', 'input', { placeholder: 'أو أمر للفريق (بدل الخطوات)' }),
          button(t('trigAdd'), () => act('trigger.add', { kind: value('tg-kind') || 'file', source: value('tg-source'), action: String(value('tg-prompt') || '').trim() ? `أمر: ${value('tg-prompt').trim()}` : value('tg-action') || state.actions[0]?.title }, clear('tg-source', 'tg-prompt')), 'primary')),
        ...state.triggers.map((x) => h('div', { class: 'row' }, h('span', { class: 'text' }, `${x.source} ← ${x.action}${x.error ? ` (${x.error})` : ''}`), button(t('delete'), () => act('trigger.remove', { id: x.id }), 'danger')))),
      card(t('loginTitle'), h('p', { class: 'mute' }, t('loginNote')),
        h('div', { class: 'row nowrap' }, field('lg-url', 'input', { dir: 'ltr', placeholder: 'https://example.com/mcp' }),
          button(t('loginRun'), () => run('connector.login', { url: value('lg-url') }, (o) => window.open(o.url, '_blank', 'noreferrer,noopener')), 'primary'),
          button(t('loginAdd'), () => act('connector.add', { name: new URL(value('lg-url')).hostname, url: value('lg-url') }, clear('lg-url'))))),
      card(t('screenTitle'), h('p', { class: 'mute' }, t('screenNote')),
        h('div', { class: 'row' }, h('span', { class: 'pill' }, state.screen.every ? `${t('screenOn')} ${state.screen.every}` : t('screenOff')),
          select('sc-every', [['0', t('screenOff')], ['2', '2'], ['5', '5'], ['15', '15'], ['30', '30']]), button(t('save'), () => act('screen.every', { minutes: value('sc-every') })),
          button(t('screenNow'), () => run('screen.snap', {})), button(t('screenClear'), () => act('screen.clear', {}), 'danger')),
        field('sc-note', 'textarea', { rows: 2, placeholder: t('screenPaste') }), button(t('screenAdd'), () => act('screen.note', { text: value('sc-note') }, clear('sc-note'))),
        h('div', { class: 'row nowrap' }, field('sc-q', 'input', { placeholder: t('screenSearch') }), button(t('search'), () => run('screen.search', { q: value('sc-q') }, (o) => drafts.set('sc-rows', o.rows)))),
        h('p', { class: 'mute' }, `${state.screen.count} ${t('screenCount')}`),
        ...rows.map((r) => h('div', { class: 'card' }, h('p', { class: 'mute' }, new Date(r.at).toLocaleString('ar-EG')), h('div', { class: 'text' }, r.text)))),
    ];
  }

  async function sound(query, body) {
    try {
      const res = await fetch(`/api/sound?${new URLSearchParams(query)}`, { method: 'POST', headers: { 'x-ui-token': token }, body });
      if (!res.ok) throw new Error((await res.json()).error);
      drafts.set('snd-out', URL.createObjectURL(await res.blob()));
      render();
    } catch (e) { alert(e.message); }
  }

  function lab() {
    const file = drafts.get('snd-file');
    const report = drafts.get('dt-report');
    return [
      card(t('soundTitle'), h('p', { class: 'mute' }, t('soundNote')),
        h('div', { class: 'row' }, filePick('snd-file', 'audio/*,video/*'), file && h('span', { class: 'mute' }, file.name), select('snd-filter', state.sound.filters),
          button(t('soundRun'), () => (file ? sound({ name: file.name, filter: value('snd-filter') || state.sound.filters[0][0] }, file) : alert(t('soundPick'))), 'primary')),
        h('div', { class: 'row' }, select('fx-kind', state.sound.effects.map((e) => [e, e])), field('fx-seconds', 'input', { type: 'number', min: 1, max: 60, placeholder: t('seconds') }),
          button(t('soundMake'), () => sound({ effect: value('fx-kind') || state.sound.effects[0], seconds: value('fx-seconds') }))),
        value('snd-out') && h('div', {}, h('audio', { controls: true, src: value('snd-out') }), h('a', { class: 'btn', href: value('snd-out'), download: 'wokala.mp3' }, t('download')))),
      card(t('detectTitle'), h('p', { class: 'mute' }, t('detectNote')),
        field('dt-text', 'textarea', { rows: 6, placeholder: t('detectHint') }),
        h('div', { class: 'row' }, button(t('detectRun'), () => run('detect.run', { text: value('dt-text') }, (o) => drafts.set('dt-report', o)), 'primary'),
          button(t('detectAsk'), () => act('detect.ask', { text: value('dt-text') }, () => alert(t('detectSent'))))),
        report && h('div', {}, h('h3', {}, report.verdict), report.score !== null && h('p', {}, `${t('detectScore')} ${report.score}%`), h('ul', {}, report.signals.map((s) => h('li', {}, s))))),
      mic(),
      sfx(),
      shapes(),
      tracker(),
      mix(),
      genes(),
    ];
  }

  function mic() {
    const devices = drafts.get('mic-devices') ?? [];
    return card(t('micTitle'), h('p', { class: 'mute' }, t('micNote')),
      h('div', { class: 'row' }, select('mic-voice', VOICES.map(([id]) => [id, t(`voice_${id}`)])),
        h('label', {}, h('input', { type: 'checkbox', checked: drafts.get('mic-listen') === true, onchange: (e) => drafts.set('mic-listen', e.target.checked) }), t('micListen')),
        devices.length > 0 && select('mic-out', [['', t('micDefault')], ...devices]),
        button(micOn() ? t('voiceStop') : t('micStart'), async () => {
          if (micOn()) { stopMic(); return render(); }
          try {
            await startMic({ voice: value('mic-voice') || 'clean', listen: drafts.get('mic-listen') === true, output: value('mic-out') }, (blob) => { drafts.set('mic-take', URL.createObjectURL(blob)); render(); });
            drafts.set('mic-devices', await outputs());
            render();
          } catch { alert(t('micDenied')); }
        }, micOn() ? 'danger' : 'primary')),
      value('mic-take') && h('div', {}, h('audio', { controls: true, src: value('mic-take') }), h('a', { class: 'btn', href: value('mic-take'), download: 'wokala-record.webm' }, t('download'))));
  }

  const found = (tag) => state.tasks.filter((x) => (x.result ?? '').includes(`\`\`\`${tag}`)).slice(0, 4);
  function sfx() {
    return card(t('sfxTitle'), h('p', { class: 'mute' }, t('sfxNote')),
      h('div', { class: 'row nowrap' }, field('sfx-text', 'input', { placeholder: t('sfxHint') }), button(t('sfxAsk'), () => act('sfx.ask', { text: value('sfx-text') }, clear('sfx-text')), 'primary')),
      ...found('wokala-sfx').map((x) => h('div', { class: 'row' }, h('span', { class: 'mute' }, x.prompt.split('\n')[0].split(': ').pop()), button(t('sfxMake'), () => run('sfx.make', { id: x.id }, (o) => drafts.set('sfx-out', `data:audio/wav;base64,${o.audio}`))))),
      value('sfx-out') && h('div', {}, h('audio', { controls: true, src: value('sfx-out') }), h('a', { class: 'btn', href: value('sfx-out'), download: 'effect.wav' }, t('download'))));
  }

  function shapes() {
    const view = drafts.get('shape-view');
    const show = async (spec) => {
      view?.dispose();
      const next = await shapeViewer(spec);
      drafts.set('shape-view', next);
      render();
    };
    return card(t('shapeTitle'), h('p', { class: 'mute' }, t('shapeNote')),
      h('div', { class: 'row nowrap' }, field('shape-text', 'input', { placeholder: t('shapeHint') }), button(t('shapeAsk'), () => act('shape.ask', { text: value('shape-text') }, clear('shape-text')), 'primary')),
      ...found('wokala-3d').map((x) => h('div', { class: 'row' }, h('span', { class: 'mute' }, `#${x.id}`), button(t('shapeShow'), () => run('shape.get', { id: x.id }, show)))),
      view && h('div', {}, view.element, h('div', { class: 'row' }, button('STL', () => save('wokala.stl', view.stl())), button('OBJ', () => save('wokala.obj', view.obj())), button(t('delete'), () => { view.dispose(); drafts.delete('shape-view'); render(); }))));
  }

  // «جينات» الصورة: منزلقات بتتحول لوصف، ومزود الصور السحابي بيعدّل صورتك بيه.
  function genes() {
    if (!state.settings.media) return card(t('geneTitle'), h('p', { class: 'mute' }, t('geneOff')));
    const list = [['age', t('geneAge')], ['light', t('geneLight')], ['style', t('geneStyle')], ['detail', t('geneDetail')]];
    const words = { age: ['much younger look', 'much older look'], light: ['dark moody lighting', 'bright daylight'], style: ['flat illustration style', 'photographic realism'], detail: ['minimal simple', 'rich intricate detail'] };
    const send = async () => {
      const file = drafts.get('gene-file');
      if (!file) return alert(t('soundPick'));
      const bitmap = await createImageBitmap(file);
      const canvas = h('canvas', { width: 1024, height: 1024 });
      canvas.getContext('2d').drawImage(bitmap, 0, 0, 1024, 1024);
      const picture = canvas.toDataURL('image/png').split(',')[1];
      const prompt = list.map(([k]) => { const v = Number(drafts.get(`gene-${k}`) ?? 0); return v ? `${Math.abs(v)}% towards ${words[k][v > 0 ? 1 : 0]}` : ''; }).filter(Boolean).join(', ') || 'a gentle variation';
      const provider = state.providers.find((p) => p.id === (value('gene-provider') || state.providers[0]?.id));
      if (provider?.paid && !confirm(t('paidAsk'))) return;
      run('media.edit', { id: provider?.id, model: value('gene-model'), prompt, picture, approved: !!provider?.paid }, (o) => drafts.set('gene-out', `data:image/png;base64,${o.image}`));
    };
    return card(t('geneTitle'), h('p', { class: 'mute' }, t('geneNote')), filePick('gene-file', 'image/*'),
      ...list.map(([k, label]) => h('label', {}, label, h('input', { type: 'range', min: -100, max: 100, value: drafts.get(`gene-${k}`) ?? 0, oninput: (e) => drafts.set(`gene-${k}`, e.target.value) }))),
      h('div', { class: 'row' }, select('gene-provider', state.providers.map((p) => [p.id, p.name])), field('gene-model', 'input', { dir: 'ltr', placeholder: 'model' }), button(t('soundRun'), send, 'primary')),
      value('gene-out') && h('div', {}, h('img', { class: 'gene', src: value('gene-out') }), h('a', { class: 'btn', href: value('gene-out'), download: 'variation.png' }, t('download'))));
  }

  // الكانفاس بيتعمل مرة ويتعاد استعماله عشان إعادة رسم الشاشة ما توقفش التتبّع.
  function tracker() {
    const canvas = drafts.get('track-canvas') ?? h('canvas', { width: 640, height: 480, class: 'avatar' });
    drafts.set('track-canvas', canvas);
    const go = async (file) => {
      drafts.delete('track-out');
      try {
        await startTracker(canvas, file, (out) => { drafts.set('track-out', { video: URL.createObjectURL(out.video), motion: URL.createObjectURL(out.motion), count: out.count }); render(); }, { body: drafts.get('track-face-only') !== true });
        render();
      } catch (e) { alert(e.name === 'NotAllowedError' || e.name === 'NotFoundError' ? t('camDenied') : e.message); }
    };
    const out = drafts.get('track-out');
    return card(t('trackTitle'), h('p', { class: 'mute' }, t('trackNote')),
      h('div', { class: 'row' }, trackerOn()
        ? button(t('voiceStop'), () => { stopTracker(); render(); }, 'danger')
        : button(t('trackCam'), () => go(null), 'primary'),
      !trackerOn() && h('label', { class: 'btn' }, t('trackFile'), h('input', { type: 'file', accept: 'video/*', hidden: true, onchange: (e) => e.target.files[0] && go(e.target.files[0]) })),
      !trackerOn() && h('label', {}, h('input', { type: 'checkbox', checked: drafts.get('track-face-only') === true, onchange: (e) => drafts.set('track-face-only', e.target.checked) }), t('trackFaceOnly'))),
      (trackerOn() || out) && canvas,
      out && h('div', { class: 'row' }, h('a', { class: 'btn', href: out.video, download: 'avatar.webm' }, t('trackVideo')), h('a', { class: 'btn', href: out.motion, download: 'motion.json' }, `${t('trackMotion')} (${out.count})`)));
  }

  // مزج صورتين ومنزلقات شكلية، كله في المتصفح.
  function mix() {
    const canvas = drafts.get('mix-canvas') ?? h('canvas', { width: 640, height: 640, class: 'mix' });
    drafts.set('mix-canvas', canvas);
    const num = (key, fallback) => Number(drafts.get(key) ?? fallback);
    const draw = () => {
      const g = canvas.getContext('2d');
      g.clearRect(0, 0, 640, 640);
      g.filter = `brightness(${num('mx-light', 100)}%) contrast(${num('mx-contrast', 100)}%) saturate(${num('mx-color', 100)}%) hue-rotate(${num('mx-hue', 0)}deg)`;
      for (const [key, alpha] of [['mix-a', 1], ['mix-b', num('mx-blend', 50) / 100]]) {
        const img = drafts.get(key);
        if (img) { g.globalAlpha = alpha; g.drawImage(img, 0, 0, 640, 640); }
      }
      g.globalAlpha = 1;
    };
    const pick = (key) => h('input', { type: 'file', accept: 'image/*', onchange: async (e) => { drafts.set(key, await createImageBitmap(e.target.files[0])); draw(); } });
    const slider = (key, label, min, max, start) => h('label', {}, label, h('input', { type: 'range', min, max, value: num(key, start), oninput: (e) => { drafts.set(key, e.target.value); draw(); } }));
    draw();
    return card(t('mixTitle'), h('p', { class: 'mute' }, t('mixNote')), h('div', { class: 'row' }, pick('mix-a'), pick('mix-b')),
      h('div', { class: 'row' }, slider('mx-blend', t('mixBlend'), 0, 100, 50), slider('mx-light', t('mixLight'), 40, 180, 100), slider('mx-contrast', t('mixContrast'), 40, 180, 100), slider('mx-color', t('mixColor'), 0, 250, 100), slider('mx-hue', t('mixHue'), -180, 180, 0)),
      canvas, button(t('download'), () => canvas.toBlob((b) => save('wokala-mix.png', b))));
  }

  function windows() {
    const list = state.windows;
    const saveAll = (list) => act('desk.save', { windows: list });
    const drag = (i, el) => (e) => {
      const start = { x: e.clientX, y: e.clientY, l: el.offsetLeft, t: el.offsetTop };
      const move = (m) => { el.style.left = `${Math.max(start.l + m.clientX - start.x, 0)}px`; el.style.top = `${Math.max(start.t + m.clientY - start.y, 0)}px`; };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        saveAll(list.map((w, n) => (n === i ? { ...w, x: el.offsetLeft, y: el.offsetTop } : w)));
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    };
    const proposals = state.tasks.filter((x) => /```wokala-windows/.test(x.result ?? '')).slice(0, 3);
    return [
      card(t('deskWork'), h('p', { class: 'mute' }, t('deskWorkNote')),
        h('div', { class: 'row nowrap' }, field('wd-goal', 'input', { placeholder: t('deskGoal') }), button(t('mcAsk'), () => act('desk.ask', { goal: value('wd-goal') }, clear('wd-goal')), 'primary')),
        ...proposals.map((x) => h('div', { class: 'row' }, h('span', { class: 'mute' }, `#${x.id}`), button(t('deskApply'), () => act('desk.fromTask', { id: x.id })))),
        h('div', { class: 'row' }, field('wd-title', 'input', { placeholder: t('mcTitle') }), button(t('deskOpenWindow'), () => saveAll([...list, { title: value('wd-title'), text: '' }]).then(clear('wd-title'))))),
      h('div', { class: 'surface' }, list.map((w, i) => {
        const el = h('div', { class: 'window', style: `left:${w.x}px;top:${w.y}px` });
        el.append(h('header', { onpointerdown: drag(i, el) }, h('span', {}, w.title), h('button', { type: 'button', onpointerdown: (e) => e.stopPropagation(), onclick: () => saveAll(list.filter((_, n) => n !== i)) }, '×')),
          h('textarea', { id: `wd-${i}`, value: w.text, onchange: (e) => saveAll(list.map((x, n) => (n === i ? { ...x, text: e.target.value } : x))) }));
        return el;
      })),
    ];
  }

  return { chat, club, city, vault, lab, windows };
}
