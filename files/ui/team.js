// الوصفات، وحدود كل وكيل وهدفه وتقييمه، واستقبال الأوامر من برنامج على نفس الجهاز.
import { h } from './dom.js';

export function createTeamViews({ t, state, drafts, render, field, button, card, act }) {
  const load = (p) => { drafts.set('pb-id', p.id ?? ''); drafts.set('pb-name', p.name); drafts.set('pb-steps', p.steps); render(); };
  const number = (value, onchange) => h('input', { type: 'number', min: 0, class: 'num', value, onchange: (e) => onchange(e.target.value) });
  const flow = () => {
    const lines = String(drafts.get('pb-steps') ?? '').split('\n').filter((l) => l.trim());
    if (!lines.length) return null;
    const put = (next) => { drafts.set('pb-steps', next.join('\n')); render(); };
    const move = (i, d) => { const next = [...lines]; [next[i], next[i + d]] = [next[i + d], next[i]]; put(next); };
    const drop = (from, to) => { if (from === to || !(from >= 0 && from < lines.length)) return; const next = [...lines]; next.splice(to, 0, ...next.splice(from, 1)); put(next); };
    return h('div', { class: 'flow' }, lines.map((line, i) => h('div', { class: `node ${line.trim() === 'وقفة' ? 'gate' : ''}`, draggable: 'true', title: 'اسحب لترتيب الخطوات', ondragstart: (e) => e.dataTransfer.setData('text/plain', String(i)), ondragover: (e) => e.preventDefault(), ondrop: (e) => { e.preventDefault(); drop(Number(e.dataTransfer.getData('text/plain') || -1), i); } }, h('span', { class: 'text' }, line),
      i > 0 && button('↑', () => move(i, -1), 'chip'), i < lines.length - 1 && button('↓', () => move(i, 1), 'chip'), button('×', () => put(lines.filter((_, n) => n !== i)), 'chip'))));
  };
  return () => [
    card(t('playbooks'), h('p', { class: 'mute' }, t('playbookNote')),
      h('div', { class: 'chips' }, state.playbooks.map((p) => button(p.name, () => load(p), 'chip primary')), state.playbookPresets.map((p) => button(`+ ${p.name}`, () => load({ name: p.name, steps: p.steps }), 'chip'))),
      field('pb-name', 'input', { placeholder: t('playbookName') }), field('pb-steps', 'textarea', { rows: 5, placeholder: t('playbookHint') }), flow(),
      h('div', { class: 'row' }, state.agents.filter((a) => a.role === 'worker').slice(0, 8).map((a) => button(`+ ${a.name}`, () => { drafts.set('pb-steps', `${drafts.get('pb-steps') ?? ''}\n${a.name}: `.trim()); render(); }, 'chip')), button(t('addGate'), () => { drafts.set('pb-steps', `${drafts.get('pb-steps') ?? ''}\nوقفة`.trim()); render(); }, 'chip')),
      h('div', { class: 'row' }, button(t('save'), () => act('playbook.save', { id: drafts.get('pb-id'), name: drafts.get('pb-name'), steps: drafts.get('pb-steps') })),
        drafts.get('pb-id') && button(t('remove'), () => act('playbook.remove', { id: drafts.get('pb-id') }, () => ['pb-id', 'pb-name', 'pb-steps'].forEach((k) => drafts.delete(k))))),
      field('pb-input', 'textarea', { rows: 2, placeholder: t('playbookInput') }),
      button(t('playbookRun'), () => act('playbook.run', { steps: drafts.get('pb-steps'), name: drafts.get('pb-name'), input: drafts.get('pb-input') }, () => drafts.delete('pb-input')), 'primary')),
    card(t('limitsTitle'), h('p', { class: 'mute' }, t('limitsNote')),
      h('div', { class: 'scroll' }, h('table', { class: 'grid' }, h('tr', {}, [t('provName'), t('agentGoal'), t('agentLimit'), t('agentToday'), t('agentScore'), t('dialect'), 'المسؤول عنه', 'ممنوع عليه', ''].map((x) => h('th', {}, x))),
        state.agents.map((a) => {
          const score = state.scores.find((s) => s.agent_id === a.id);
          return h('tr', {}, h('td', {}, a.name),
            h('td', {}, h('input', { type: 'text', value: a.goal ?? '', onchange: (e) => act('agent.limits', { id: a.id, goal: e.target.value }) })),
            h('td', {}, number(a.daily_limit ?? 0, (v) => act('agent.limits', { id: a.id, dailyLimit: v }))),
            h('td', {}, String(state.today.find((s) => s.agent_id === a.id)?.total ?? 0)),
            h('td', {}, score ? `👍 ${score.good} · 👎 ${score.bad}` : '—'),
            h('td', {}, ((el) => { el.value = state.settings.dialects[a.id] ?? ''; return el; })(h('select', { class: 'narrow', 'aria-label': t('dialect'), onchange: (e) => act('agent.dialect', { id: a.id, dialect: e.target.value }) }, ['', 'مصري', 'خليجي', 'شامي', 'مغربي', 'فصحى'].map((d) => h('option', { value: d }, d || t('dialectAuto')))))),
            h('td', {}, h('input', { type: 'text', class: 'narrow', 'aria-label': 'المسؤول عنه', value: a.owner ?? '', onchange: (e) => act('agent.limits', { id: a.id, owner: e.target.value }) })),
            h('td', {}, h('details', {}, h('summary', {}, a.deny ? `${a.deny.split(',').length} أنواع` : 'ولا حاجة'), ...[['read', 'القراءة'], ['edit', 'التعديل'], ['delete', 'المسح'], ['move', 'النقل'], ['execute', 'تشغيل أوامر'], ['fetch', 'النت'], ['search', 'البحث']].map(([k, label]) => h('label', {}, h('input', { type: 'checkbox', checked: (a.deny ?? '').split(',').includes(k), onchange: (e) => { const set = new Set((a.deny ?? '').split(',').filter(Boolean)); if (e.target.checked) set.add(k); else set.delete(k); act('agent.limits', { id: a.id, deny: [...set] }); } }), ' ', label)))),
            h('td', {}, button(a.enabled ? t('pause') : t('resume'), () => act('agent.limits', { id: a.id, enabled: !a.enabled }), 'chip')));
        }))),
      h('label', {}, t('maxSteps'), ' ', number(state.settings.maxSteps, (v) => act('settings.save', { maxSteps: v }))),
      h('label', {}, h('input', { type: 'checkbox', checked: state.settings.autoResume, onchange: (e) => act('settings.save', { autoResume: e.target.checked }) }), ' ', t('autoResume'))),
      h('label', {}, h('input', { type: 'checkbox', checked: state.settings.delegation, onchange: (e) => act('settings.save', { delegation: e.target.checked }) }), ' ', t('delegation')),
      h('label', {}, t('approvalMode'), ' ', ((el) => { el.value = state.settings.approvalMode; return el; })(h('select', { class: 'narrow', onchange: (e) => {
        if (e.target.value === 'auto' && !confirm(t('autoConfirm'))) { e.target.value = 'ask'; return; }
        act('settings.save', { approvalMode: e.target.value });
      } }, h('option', { value: 'ask' }, t('modeAsk')), h('option', { value: 'auto' }, t('modeAuto'))))),
      h('label', {}, h('input', { type: 'checkbox', checked: state.settings.media, onchange: (e) => act('settings.save', { media: e.target.checked }) }), ' ', t('media')),
      h('label', {}, h('input', { type: 'checkbox', checked: state.settings.respCache, onchange: (e) => act('settings.save', { respCache: e.target.checked }) }), ' ', t('respCache')),
    card(t('abTitle'), h('p', { class: 'mute' }, t('abNote')),
      h('div', { class: 'row' }, ((el) => { el.value = drafts.get('ab-id') ?? state.agents.find((a) => a.role === 'worker')?.id; return el; })(h('select', { class: 'narrow', onchange: (e) => drafts.set('ab-id', e.target.value) }, state.agents.filter((a) => a.role === 'worker').map((a) => h('option', { value: a.id }, a.name))))),
      field('ab-new', 'textarea', { rows: 3, placeholder: t('abNew') }), field('ab-sample', 'textarea', { rows: 2, placeholder: t('abSample') }),
      button(t('abRun'), () => act('agent.compare', { id: drafts.get('ab-id') ?? state.agents.find((a) => a.role === 'worker')?.id, alternative: drafts.get('ab-new'), sample: drafts.get('ab-sample'), rounds: Number(drafts.get('ab-rounds') || 1) }), 'primary'),
      h('label', {}, 'عدد الجولات ', h('select', { onchange: (e) => drafts.set('ab-rounds', e.target.value) }, ['1', '2', '3'].map((n) => h('option', { value: n, selected: (drafts.get('ab-rounds') ?? '1') === n }, n)))),
      state.abResult && h('div', {}, h('div', { class: 'text' }, `${state.abResult.newWon ? t('abNewWon') : t('abOldWon')} — ${state.abResult.why}`), state.abResult.newWon && button(t('abAdopt'), () => act('agent.adopt', {})))),
    card(t('hireTitle'), h('p', { class: 'mute' }, t('hireNote')), h('div', { class: 'row nowrap' }, field('hr-need', 'input', { placeholder: t('hireNeed') }), button(t('hireAsk'), () => act('staff.suggest', { need: drafts.get('hr-need') }, () => drafts.delete('hr-need')), 'primary')),
      state.hireProposal && h('div', {}, h('strong', {}, state.hireProposal.name), h('div', { class: 'text' }, state.hireProposal.instructions),
        h('div', { class: 'row' }, button(t('approve'), () => act('staff.accept', {}), 'primary'), button(t('reject'), () => act('staff.reject', {}))))),
    card(t('hookTitle'), h('p', { class: 'mute' }, t('hookInNote')),
      h('label', {}, h('input', { type: 'checkbox', checked: Boolean(state.hook), onchange: (e) => act('hook.set', { on: e.target.checked }) }), ' ', t('hookOn')),
      state.hook ? h('div', { class: 'text', dir: 'ltr' }, `POST ${location.origin}/hook\nx-hook-token: ${state.hook}\n{"prompt":"..."}`) : null),
  ];
}
