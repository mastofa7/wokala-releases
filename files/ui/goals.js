// شاشة وكيل الهدف.
import { h } from './dom.js';

export function createGoalViews({ t, state, drafts, field, button, card, act }) {
  const workers = state.agents.filter((a) => a.role === 'worker' && a.enabled);
  const select = (key, options) => {
    const el = h('select', { class: 'narrow', onchange: (e) => drafts.set(key, e.target.value) }, options.map(([v, l]) => h('option', { value: v }, l)));
    el.value = drafts.get(key) ?? options[0]?.[0];
    return el;
  };
  const check = (source) => h('label', {}, h('input', { type: 'checkbox', checked: drafts.get(`goal-${source}`) ?? source === 'lists', onchange: (e) => drafts.set(`goal-${source}`, e.target.checked) }), ' ', t(`goalSrc_${source}`));
  return () => [
    card(t('goalNew'), h('p', { class: 'mute' }, t('goalNote')),
      field('goal-text', 'textarea', { rows: 2, placeholder: t('goalHint') }),
      h('div', { class: 'row' }, select('goal-worker', workers.map((w) => [w.id, w.name])), select('goal-every', ['daily', 'weekly', 'manual'].map((v) => [v, t(`goal_${v}`)]))),
      h('div', { class: 'row' }, ['lists', 'books', 'memory'].map(check)),
      button(t('goalAdd'), () => act('goal.save', {
        text: drafts.get('goal-text'), worker: drafts.get('goal-worker') ?? workers[0]?.id, every: drafts.get('goal-every') ?? 'daily',
        sources: ['lists', 'books', 'memory'].filter((s) => drafts.get(`goal-${s}`) ?? s === 'lists'),
      }, () => drafts.delete('goal-text')), 'primary')),
    ...state.goals.map((g) => card(g.text,
      h('p', { class: 'mute' }, `${workers.find((w) => w.id === g.worker)?.name ?? g.worker} · ${t(`goal_${g.every}`)} · ${g.sources.map((s) => t(`goalSrc_${s}`)).join('، ')}`),
      h('div', { class: 'row' }, button(g.running ? t('goalRunning') : t('goalRun'), () => act('goal.run', { id: g.id }), 'primary'), button(t('goalDelete'), () => act('goal.remove', { id: g.id }), 'danger')),
      [...g.log].reverse().map((x, i) => h('details', { open: i === 0 }, h('summary', {}, new Date(x.at).toLocaleString('ar-EG')), h('div', { class: 'text' }, x.report), h('p', { class: 'mute' }, `${t('goalRead')} ${x.read.join('، ') || '—'}`))))),
  ];
}
