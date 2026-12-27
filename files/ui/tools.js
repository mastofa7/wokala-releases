// شاشة «التحقيق»: مقابلة نسختين، وكشف النقل من كتبك.
import { h } from './dom.js';

const local = { diff: null, copied: null, busy: false };

export function createToolViews({ t, api, render, field, button, card, getState, drafts, exportWord }) {
  const run = async (key, name, body) => {
    local.busy = true; render();
    try { local[key] = await api(name, body()); } catch (e) { alert(e.message); }
    local.busy = false; render();
  };

  function compare() {
    const state = getState();
    const first = field('cmp-a', 'textarea', { rows: 6, placeholder: t('firstCopy') });
    const second = field('cmp-b', 'textarea', { rows: 6, placeholder: t('secondCopy') });
    const strict = h('input', { type: 'checkbox', checked: drafts.get('cmp-strict') ?? false, onchange: (e) => drafts.set('cmp-strict', e.target.checked) });
    const check = field('copy-text', 'textarea', { rows: 6, placeholder: t('copyHint') });
    const d = local.diff; const c = local.copied;
    return [
      card(t('collateTitle'), h('p', { class: 'mute' }, t('collateNote')), first, second,
        h('div', { class: 'row' }, button(t('collateRun'), () => run('diff', 'collate', () => ({ first: first.value, second: second.value, strict: strict.checked })), 'primary'),
          h('label', {}, strict, ' ', t('strict')))),
      d && card(`${t('differences')}: ${d.differences.length}`,
        h('div', { class: 'page-text diff' }, d.parts.flatMap((p) => (p.same !== undefined ? `${p.same} ` : [p.first && h('del', {}, p.first), ' ', p.second && h('ins', {}, p.second), ' ']))),
        d.differences.length > 0 && h('ol', {}, d.differences.slice(0, 500).map((x) => h('li', {}, `${x.first ? `«${x.first}»` : t('nothing')} ← → ${x.second ? `«${x.second}»` : t('nothing')}`))),
        h('div', { class: 'row' }, button(t('dl_docx'), () => exportWord({ report: d.report, title: t('collateTitle') }, 'مقابلة.docx')))),
      card(t('copiedTitle'), h('p', { class: 'mute' }, t('copiedNote')), check,
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary', disabled: !state.books.length || local.busy, onclick: () => run('copied', 'copied', () => ({ text: check.value })) }, t('copiedRun')),
          !state.books.length && h('span', { class: 'mute' }, t('noBooks')))),
      c && card(`${t('copiedShare')} ${c.percent}% (${c.copied} / ${c.total})`,
        !c.matches.length && h('p', { class: 'mute' }, t('noCopy')),
        c.matches.map((m) => h('div', { class: 'hit' }, h('span', { class: 'pill warn' }, `«${m.title}»، ${t('printedPage')} ${m.page} · ${m.words}`), h('div', { class: 'quote' }, m.text)))),
    ];
  }

  return { compare };
}
