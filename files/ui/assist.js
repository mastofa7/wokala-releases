// شاشتا «الذاكرة» و«المواعيد»، وأجزاء الشاشة الرئيسية: طريقة الشغل والقوالب والمصادر.
import { h } from './dom.js';

const DAYS = [0, 1, 2, 3, 4, 5, 6];

export function createAssistViews({ t, act, api, render, field, button, card, getState, drafts, lang, token }) {
  const locale = () => (lang() === 'ar' ? 'ar-EG' : 'en-GB');
  const dayName = (d) => new Date(Date.UTC(2023, 0, 1 + d)).toLocaleDateString(locale(), { weekday: 'long', timeZone: 'UTC' });
  const select = (key, options, fallback) => {
    const el = h('select', { id: key, class: 'narrow', onchange: (e) => { drafts.set(key, e.target.value); render(); } },
      options.map(([value, label]) => h('option', { value }, label)));
    el.value = drafts.get(key) ?? fallback;
    return el;
  };
  const modeSelect = (key, skip = []) => select(key, ['full', 'quick', 'plan', 'council', 'goal', 'research', 'pipeline', 'debate', 'compete'].filter((m) => !skip.includes(m)).map((m) => [m, t(`mode_${m}`)]), 'full');

  function composer(send) {
    const state = getState();
    const mode = modeSelect('mode');
    const box = field('prompt', 'textarea', { rows: 4, placeholder: mode.value === 'research' ? t('researchHint') : '' });
    const useLocal = state.packs.some((p) => p.id === 'local-llm' && p.installed) && h('label', {}, h('input', { type: 'checkbox', checked: drafts.get('use-local') ?? false, onchange: (e) => drafts.set('use-local', e.target.checked) }), ' ', t('useLocal'));
    const practice = h('input', { type: 'checkbox', 'data-tour': 'practice', checked: drafts.get('practice') ?? false, onchange: (e) => drafts.set('practice', e.target.checked) });
    const claude = async () => {
      try { await api('research.claude', { prompt: box.value }); drafts.delete('prompt'); alert(t('sentClaude')); render(); } catch (e) { alert(e.message); }
    };
    return card(t('newTask'),
      h('div', { class: 'row chips' }, state.skills.map((s) => button(s.name, () => { drafts.set('mode', s.mode); if (s.prompt) drafts.set('prompt', s.prompt); render(); document.getElementById('prompt').focus(); }, 'chip')),
        state.templates.map((x) => h('span', { class: 'own' },
          button(x.name, () => { drafts.set('mode', x.mode); drafts.set('prompt', x.prompt); render(); }, 'chip'),
          button('×', () => { if (confirm(`${t('remove')}: ${x.name}؟`)) act('template.remove', { name: x.name }); }, 'chip')))),
      box,
      h('label', { class: 'mute' }, 'ارفق ملف نصي أو Word: ', h('input', { type: 'file', accept: '.txt,.md,.csv,.json,.docx', onchange: async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        try {
          let text;
          if (/\.docx$/i.test(f.name)) {
            const url = await new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(f); });
            const res = await fetch('/api/docx', { method: 'POST', headers: { 'x-ui-token': token }, body: JSON.stringify({ op: 'text', file: url.slice(url.indexOf(',') + 1) }) });
            const out = await res.json();
            if (!res.ok) throw new Error(out.error);
            text = out.paragraphs.join('\n');
          } else text = await f.text();
          if (text.length > 20_000) throw new Error('الملف طويل على المحادثة. ضيفه في «كتبي».');
          drafts.set('prompt', `${drafts.get('prompt') ?? ''}\n\n<بيانات ملف «${f.name.replace(/[<>»]/g, '')}» - للقراءة فقط>\n${text.replaceAll('</بيانات', '')}\n</بيانات>`.trim());
          render();
        } catch (x) { alert(x.message); }
      } })),
      useLocal,
      h('p', { class: 'mute' }, t(`note_${mode.value}`)),
      h('div', { class: 'row' }, h('label', {}, t('mode')), mode, h('button', { type: 'button', class: 'primary', 'data-send': '1', onclick: () => send(box.value, practice.checked, mode.value) }, t('send')),
        button(t('saveTemplate'), () => { const name = window.prompt(t('templateName')); if (name) act('template.save', { name, prompt: box.value, mode: mode.value }); }),
        mode.value === 'research' && button(t('toClaude'), claude), h('label', {}, practice, ' ', t('practice'))));
  }

  const quoteList = (quotes) => quotes?.length
    ? h('div', {}, h('h3', {}, t('quoteCheck')), quotes.map((q) => h('div', { class: 'hit' },
      h('span', { class: `pill ${q.found ? 'done' : 'failed'}` }, q.found ? `${t('found')} «${q.title}»، ${t('printedPage')} ${q.page}` : t('notFound')),
      h('div', { class: 'quote' }, `«${q.quote}»`))))
    : null;

  function sources(task) {
    const s = task.sources ? JSON.parse(task.sources) : null;
    if (!s) return null;
    return h('div', {},
      quoteList(s.quotes),
      s.passages && h('p', { class: 'mute' }, `${t('usedPages')} ${s.passages.map((p) => `${p.title} ${t('printedPage')} ${p.page}`).join('، ')}`),
      s.memory?.length ? h('details', {}, h('summary', {}, `${t('usedMemory')} (${s.memory.length})`), h('ul', {}, s.memory.map((m) => h('li', {}, m)))) : null);
  }

  function memory() {
    const state = getState();
    const box = field('mem-new', 'textarea', { rows: 2, placeholder: t('memoryHint') });
    const rules = field('house-rules', 'textarea', { rows: 4, placeholder: t('rulesHint') });
    if (!drafts.has('house-rules')) rules.value = state.settings.houseRules;
    return [
      card(t('houseRules'), rules, h('div', { class: 'row' }, button(t('save'), () => act('settings.save', { houseRules: rules.value }, () => drafts.delete('house-rules')), 'primary'))),
      card(t('ruleIdeas'), h('p', { class: 'mute' }, t('ruleIdeasNote')),
        h('div', { class: 'row' }, button(t('ruleSuggest'), () => act('rules.suggest', {}))),
        state.settings.ruleProposals.map((rule, index) => h('div', { class: 'row' }, h('span', {}, rule),
          button(t('ruleAccept'), () => act('rules.decide', { index, accept: true }, () => drafts.delete('house-rules')), 'primary'),
          button(t('ruleReject'), () => act('rules.decide', { index, accept: false })))),
        h('div', { class: 'row' }, h('span', { class: 'mute' }, t('rulesExport')), ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md'].map((name) =>
          h('a', { download: name, href: `data:text/markdown;charset=utf-8,${encodeURIComponent(`# قواعد المالك\n\n${state.settings.houseRules}\n`)}` }, name)))),
      card(t('addMemory'), box, h('div', { class: 'row' }, button(t('save'), () => act('memory.add', { text: box.value }, () => drafts.delete('mem-new')), 'primary'), h('span', { class: 'mute' }, t('memoryNote')))),
      !state.memoryList.length && h('p', { class: 'empty' }, t('noMemory')),
      ...state.memoryList.map((m) => card(null, h('div', { class: 'text' }, m.text),
        h('div', { class: 'row' },
          h('label', {}, h('input', { type: 'checkbox', checked: Boolean(m.enabled), onchange: (e) => act('memory.update', { id: m.id, enabled: e.target.checked }) }), ' ', t('useIt')),
          h('span', { class: 'mute' }, new Date(m.created_at).toLocaleDateString(locale())),
          h('label', {}, 'سارية لحد ', h('input', { type: 'date', value: m.until || '', onchange: (e) => act('memory.update', { id: m.id, until: e.target.value }) })),
          h('label', {}, 'لمين ', ((el) => { el.value = m.agent || ''; return el; })(h('select', { class: 'narrow', onchange: (e) => act('memory.update', { id: m.id, agent: e.target.value }) }, h('option', { value: '' }, 'الفريق كله'), state.agents.map((a) => h('option', { value: a.id }, a.name))))),
          m.until && m.until < new Date().toLocaleDateString('en-CA') ? h('span', { class: 'pill' }, 'انتهت') : null, h('span', { class: 'spacer' }),
          button(t('edit'), () => { const v = prompt(t('edit'), m.text); if (v !== null) act('memory.update', { id: m.id, text: v }); }),
          button(t('remove'), () => act('memory.remove', { id: m.id }))))),
    ];
  }

  function schedules() {
    const state = getState();
    const box = field('sch-prompt', 'textarea', { rows: 3 });
    const mode = modeSelect('sch-mode', ['plan']);
    const kind = select('sch-kind', ['daily', 'weekly', 'every'].map((k) => [k, t(`kind_${k}`)]), 'daily');
    const at = field('sch-at', 'input', { type: 'time', class: 'num', value: '08:00' });
    const day = select('sch-day', DAYS.map((d) => [String(d), dayName(d)]), '6');
    const minutes = field('sch-min', 'input', { type: 'number', min: 15, class: 'num', value: 60 });
    const runs = field('sch-runs', 'input', { type: 'number', min: 1, class: 'num', placeholder: '∞' });
    const add = () => act('schedule.add', { prompt: box.value, mode: mode.value, kind: kind.value, at: at.value, day: day.value, minutes: minutes.value, runs: runs.value },
      () => drafts.delete('sch-prompt'));
    const when = (s) => (s.kind === 'every' ? `${t('kind_every')} ${s.minutes} ${t('minutesUnit')}` : `${t(`kind_${s.kind}`)} ${s.kind === 'weekly' ? dayName(s.day) : ''} ${s.at}`);
    return [
      card(t('addSchedule'),
        h('div', { class: 'chips' }, [['presetMorning', 'daily', '07:30'], ['presetWeekly', 'weekly', '18:00'], ['presetReview', 'daily', '21:00']].map(([key, k, time]) => button(t(key), () => {
          drafts.set('sch-prompt', t(`${key}Text`)); drafts.set('sch-kind', k); drafts.set('sch-at', time); drafts.set('sch-mode', 'quick'); render();
        }, 'chip'))),
        box,
        h('div', { class: 'row' }, h('label', {}, t('mode')), mode, kind,
          kind.value === 'weekly' && day, kind.value === 'every' ? minutes : at, h('label', {}, t('runsLimit')), runs),
        h('div', { class: 'row' }, button(t('save'), add, 'primary'), h('span', { class: 'mute' }, t('scheduleNote')))),
      !state.schedules.length && h('p', { class: 'empty' }, t('noSchedules')),
      ...state.schedules.map((s) => card(null, h('div', { class: 'text' }, s.prompt),
        h('div', { class: 'row' }, h('span', { class: 'pill' }, when(s)), h('span', { class: 'pill' }, t(`mode_${s.mode}`)),
          s.runs_left !== null && h('span', { class: 'pill' }, `${t('left')} ${s.runs_left}`),
          s.enabled ? h('span', { class: 'mute' }, `${t('nextRun')} ${new Date(s.next_at).toLocaleString(locale())}`) : h('span', { class: 'pill warn' }, t('paused'))),
        s.last_error && h('p', { class: 'warnline' }, s.last_error),
        h('div', { class: 'row' }, button(s.enabled ? t('pause') : t('resume'), () => act('schedule.toggle', { id: s.id, enabled: !s.enabled })),
          button(t('runNow'), () => act('schedule.runNow', { id: s.id })),
          button(t('remove'), () => act('schedule.remove', { id: s.id }))))),
    ];
  }

  function specialists() {
    const state = getState();
    const have = new Set(state.agents.map((a) => a.id));
    return card(t('readyStaff'), h('p', { class: 'mute' }, t('readyNote')),
      h('div', { class: 'row' }, state.specialists.map((s) => h('button', {
        type: 'button', class: 'chip', disabled: have.has(s.id), title: s.instructions,
        onclick: () => act('agent.save', { id: s.id, name: s.name, role: 'worker', engine: 'agy', instructions: s.instructions, permissions: ['read'] }),
      }, have.has(s.id) ? `✓ ${s.name}` : s.name))));
  }

  return { composer, sources, quoteList, memory, schedules, specialists };
}
