// شاشة المزودين، واختيار العقل لكل مهمة.
import { h } from './dom.js';

const options = (t, state) => [['', t('engineDefault')], ['agy', 'agy (Gemini)'], ...(state.providers.some((p) => !p.paid) ? [['api:router', t('provRouter')]] : []), ...state.providers.map((p) => [`api:${p.id}`, p.name])];
const select = (list, value, onchange) => {
  const el = h('select', { class: 'narrow', onchange: (e) => onchange(e.target.value) }, list.map(([v, label]) => h('option', { value: v }, label)));
  el.value = value ?? '';
  return el;
};

export function engineSelect({ t, state, drafts }) {
  if (!state.providers.length) return null;
  return h('div', { class: 'row' }, h('label', {}, t('engineLabel')), select(options(t, state), drafts.get('use-engine'), (v) => drafts.set('use-engine', v)));
}

export function providerCards({ t, state, drafts, field, button, card, act, api }) {
  // اختيار عنوان جاهز بيملا الاسم والعنوان بس.
  const preset = select([['', t('provPreset')], ...state.providerPresets.map(([n]) => [n, n])], '', (v) => {
    const found = state.providerPresets.find(([n]) => n === v);
    if (!found) return;
    for (const [key, val] of [['pv-name', found[0]], ['pv-url', found[1]]]) { drafts.set(key, val); document.getElementById(key).value = val; }
  });
  const listModels = (id) => api('provider.models', { id }).then((d) => alert(d.models.join('\n') || t('provNone')), (e) => alert(e.message));
  const name = field('pv-name', 'input', { placeholder: t('provName') });
  const url = field('pv-url', 'input', { placeholder: t('provUrl'), dir: 'ltr' });
  const model = field('pv-model', 'input', { placeholder: t('provModel'), dir: 'ltr' });
  const key = field('pv-key', 'input', { type: 'password', placeholder: t('provKey'), autocomplete: 'off', dir: 'ltr' });
  const paid = h('input', { type: 'checkbox', checked: drafts.get('pv-paid') ?? false, onchange: (e) => drafts.set('pv-paid', e.target.checked) });
  const priceIn = field('pv-in', 'input', { type: 'number', min: 0, step: 'any', class: 'num', placeholder: t('provIn') });
  const priceOut = field('pv-out', 'input', { type: 'number', min: 0, step: 'any', class: 'num', placeholder: t('provOut') });
  const effort = select(['', 'low', 'medium', 'high'].map((v) => [v, t(`effort_${v}`)]), drafts.get('pv-effort'), (v) => drafts.set('pv-effort', v));
  const add = () => act('provider.save', { name: name.value, baseUrl: url.value, model: model.value, key: key.value, paid: paid.checked, priceIn: priceIn.value, priceOut: priceOut.value, effort: effort.value },
    () => ['pv-name', 'pv-url', 'pv-model', 'pv-key', 'pv-in', 'pv-out', 'pv-paid'].forEach((k) => drafts.delete(k)));
  const cap = h('input', { type: 'number', min: 0, step: 'any', class: 'num', value: state.settings.spendCap, onchange: (e) => act('settings.save', { spendCap: e.target.value }) });
  return [
    card(t('provTitle'), h('p', { class: 'mute' }, t('provNote')),
      state.providers.map((p) => h('div', { class: 'row' }, h('strong', {}, p.name), h('span', { class: 'mute', dir: 'ltr' }, `${p.model} @ ${p.base_url}`), p.paid ? h('span', { class: 'pill warn' }, t('provPaid')) : null, button(t('provModels'), () => listModels(p.id)), button(t('remove'), () => act('provider.remove', { id: p.id })))),
      h('div', { class: 'row' }, preset, name, url, model),
      h('div', { class: 'row' }, key, h('label', {}, paid, ' ', t('provPaid')), priceIn, priceOut, h('label', {}, t('provEffort')), effort),
      h('div', { class: 'row' }, button(t('save'), add, 'primary'), button(t('provFind'), () => act('provider.discover', {}))),
      h('div', { class: 'row' }, h('label', {}, t('provFallback')), select([['', t('provNone')], ['local', 'local'], ...options(t, state).slice(1)], state.settings.fallback, (v) => act('settings.save', { fallback: v })),
        h('label', {}, t('provCap')), cap, h('span', { class: 'mute' }, `${t('provSpent')}: ${state.spent.toFixed(4)}$`))),
    state.usageByAgent?.length ? card('استهلاك كل وكيل', h('p', { class: 'mute' }, 'التوكنز بتظهر للمحركات اللي بترجّع العدد بس.'),
      h('table', { class: 'grid' }, state.usageByAgent.map((u) => h('tr', {}, h('td', {}, state.agents.find((x) => x.id === u.agent_id)?.name ?? u.agent_id), h('td', {}, `${u.total} نداء`), h('td', {}, `${u.tokens ?? 0} توكن`), h('td', {}, `${(u.cost ?? 0).toFixed(4)}$`))))) : null,
    state.usageByEngine.length ? card(t('provLog'),
      h('table', { class: 'grid' }, state.usageByEngine.map((u) => h('tr', {}, h('td', {}, u.engine), h('td', {}, `${u.total} (${u.failed} ${t('failedUnit')})`), h('td', {}, `${(u.in_tokens ?? 0) + (u.out_tokens ?? 0)} ${t('provTokens')}`), h('td', {}, `${(u.cost ?? 0).toFixed(4)}$`), h('td', {}, `${Math.round((u.ms ?? 0) / 1000)} ${t('provMs')}`)))),
      h('details', {}, h('summary', {}, t('provRecent')), h('div', { class: 'scroll' }, h('table', { class: 'grid' }, state.recentCalls.map((c) => h('tr', {},
        h('td', {}, c.created_at.slice(5, 16).replace('T', ' ')), h('td', {}, `#${c.task_id ?? ''} ${c.agent_id ?? ''}`), h('td', {}, c.model || c.engine), h('td', {}, `${c.in_tokens ?? '—'} / ${c.out_tokens ?? '—'}`), h('td', {}, `${(c.cost ?? 0).toFixed(4)}$`), h('td', {}, c.ok ? '✓' : `✗ ${c.error ?? ''}`.slice(0, 60)))))))) : null,
  ];
}
