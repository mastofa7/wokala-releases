// شاشات: التنفيذ على الجهاز، والحسابات والنشر، ومهام Claude في كروم.
import { h } from './dom.js';
import { RECIPES, GROUPS } from './recipes.js';

export function createAutomationViews({ t, state, drafts, field, button, card, act, api, refresh, render }) {
  const value = (key) => drafts.get(key) ?? '';
  const select = (key, options) => {
    const el = h('select', { class: 'narrow', onchange: (e) => { drafts.set(key, e.target.value); render(); } }, options.map(([v, l]) => h('option', { value: v }, l)));
    el.value = drafts.get(key) ?? options[0]?.[0];
    return el;
  };
  const run = async (name, body, done) => {
    try { const out = await api(name, body); done?.(out); await refresh(); } catch (e) { alert(e.message); }
  };

  function machine() {
    const fromTasks = state.tasks.filter((x) => /```wokala-steps/.test(x.result ?? '')).slice(0, 3);
    return [
      card(t('mcNew'), h('p', { class: 'mute' }, t('mcNote')),
        field('mc-goal', 'textarea', { rows: 2, placeholder: t('mcGoalHint') }),
        button(t('mcAsk'), () => act('machine.ask', { goal: value('mc-goal') }, () => drafts.delete('mc-goal')), 'primary'),
        ...fromTasks.map((x) => h('div', { class: 'row' }, h('span', { class: 'mute' }, x.prompt.split('المطلوب: ').pop().slice(0, 80)), button(t('mcUseSteps'), () => act('machine.fromTask', { id: x.id }))))),
      card(t('mcWrite'), h('p', { class: 'mute' }, t('mcSyntax')),
        field('mc-title', 'input', { placeholder: t('mcTitle') }), field('mc-dir', 'input', { dir: 'ltr', placeholder: t('mcDir') }),
        field('mc-steps', 'textarea', { rows: 4, dir: 'auto', placeholder: 'git: status\npowershell: Get-Date' }),
        button(t('mcSave'), () => act('machine.save', { title: value('mc-title'), dir: value('mc-dir'), steps: value('mc-steps') }, () => ['mc-title', 'mc-steps'].forEach((k) => drafts.delete(k))), 'primary')),
      ...state.actions.map((a) => card(a.title,
        h('p', {}, h('span', { class: `pill ${a.status}` }, t(`mc_${a.status}`))),
        h('pre', { class: 'text', dir: 'auto' }, a.steps.join('\n')),
        a.output && h('details', {}, h('summary', {}, t('mcOutput')), h('pre', { class: 'text', dir: 'ltr' }, a.output)),
        h('div', { class: 'row' }, button(t('mcRun'), () => act('machine.run', { id: a.id }), 'primary'), button(t('delete'), () => act('machine.remove', { id: a.id }), 'danger')),
        h('p', { class: 'mute' }, `${t('mcSchedule')} خطوات: ${a.title}`))),
    ];
  }

  function accounts() {
    const token = (name, label) => h('div', { class: 'row' },
      h('span', { class: `pill ${state.accounts[name] ? 'passed' : ''}` }, `${label}: ${state.accounts[name] ? t('accOn') : t('accOff')}`),
      field(`acc-${name}`, 'input', { type: 'password', dir: 'ltr', placeholder: 'token', autocomplete: 'off' }),
      button(t('accSave'), () => act('account.token', { name, value: value(`acc-${name}`) }, () => drafts.delete(`acc-${name}`))));
    const overview = drafts.get('gh-data');
    const repo = () => value('gh-repo');
    return [
      card('GitHub', h('p', { class: 'mute' }, t('ghNote')), token('github', 'GitHub'),
        h('div', { class: 'row' }, field('gh-repo', 'input', { dir: 'ltr', placeholder: 'owner/name' }), button(t('ghShow'), () => run('github.overview', { repo: repo() }, (o) => drafts.set('gh-data', o)), 'primary')),
        overview && h('div', {}, h('p', {}, `${overview.name} · ${overview.items.length} ${t('ghOpen')}`),
          ...overview.items.map((i) => h('div', { class: 'row' }, h('span', { class: 'text' }, `#${i.number} ${i.title} (${i.user})`),
            i.pr && button(t('ghReview'), () => act('github.review', { repo: overview.name, number: i.number })),
            button(t('ghComment'), () => { const text = prompt(t('ghCommentAsk')); if (text) act('github.comment', { repo: overview.name, number: i.number, text }); }))))),
      card(t('postNew'), h('p', { class: 'mute' }, t('postNote')), token('mastodon', 'Mastodon'),
        h('div', { class: 'row' }, select('post-target', [['telegram', t('postTelegram')], ['mastodon', 'Mastodon'], ['webhook', t('postHook')]]),
          field('post-address', 'input', { dir: 'ltr', placeholder: { mastodon: 'https://mastodon.social', webhook: 'https://' }[value('post-target')] ?? '@channel' })),
        field('post-text', 'textarea', { rows: 3, placeholder: t('postText') }),
        h('div', { class: 'row' }, h('label', {}, t('postAt'), field('post-at', 'input', { type: 'datetime-local' })),
          button(t('postAdd'), () => act('post.add', { target: value('post-target') || 'telegram', address: value('post-address'), text: value('post-text'), at: value('post-at') || undefined }, () => ['post-text', 'post-at'].forEach((k) => drafts.delete(k))), 'primary'))),
      ...state.posts.map((p) => card(`${p.target} · ${p.address}`,
        h('p', {}, h('span', { class: `pill ${p.status}` }, t(`post_${p.status}`)), ` ${new Date(p.at).toLocaleString('ar-EG')}`),
        h('div', { class: 'text' }, p.text), p.note && h('p', { class: 'mute' }, p.note),
        h('div', { class: 'row' }, ['failed', 'rejected'].includes(p.status) && button(t('postRetry'), () => act('post.send', { id: p.id })), button(t('delete'), () => act('post.remove', { id: p.id }), 'danger')))),
    ];
  }

  function chrome() {
    const group = value('rc-group') || GROUPS[0];
    const recipe = RECIPES.find((r) => r.id === value('rc-id') && r.group === group) ?? RECIPES.find((r) => r.group === group);
    const values = () => recipe.fields.map((_, i) => value(`rc-${recipe.id}-${i}`));
    const mine = state.inbox.filter((m) => m.brain === 'claude_desktop').slice(0, 8);
    return [
      card(t('rcNew'), h('p', { class: 'mute' }, t('rcNote')),
        h('div', { class: 'row' }, select('rc-group', GROUPS.map((g) => [g, g])), select('rc-id', RECIPES.filter((r) => r.group === group).map((r) => [r.id, r.title]))),
        ...recipe.fields.map((label, i) => field(`rc-${recipe.id}-${i}`, 'textarea', { rows: 1, placeholder: label })),
        h('div', { class: 'row' }, button(t('rcSend'), () => act('recipe.send', { id: recipe.id, values: values() }), 'primary'),
          h('label', {}, t('rcAt'), field('rc-at', 'input', { type: 'time' })),
          button(t('rcDaily'), () => act('recipe.daily', { id: recipe.id, values: values(), at: value('rc-at') }, () => alert(t('rcScheduled')))))),
      ...mine.map((m) => card(m.instruction.split('\n')[0],
        h('p', {}, h('span', { class: `pill ${m.status}` }, t(`rc_${m.status}`))),
        m.reply && h('div', { class: 'text' }, m.reply), m.question && h('p', {}, m.question))),
    ];
  }

  return { machine, accounts, chrome };
}
