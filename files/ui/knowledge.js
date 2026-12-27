// صفحات المعرفة ورسم روابطها، واقتراحات الذاكرة، والبحث في النشاط.
import { h } from './dom.js';

const s = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
};

function graph(data, open) {
  const W = 640; const H = 380;
  const at = new Map(data.nodes.map((name, i) => {
    const angle = (i / data.nodes.length) * Math.PI * 2;
    const r = data.nodes.length < 2 ? 0 : 150;
    return [name, [W / 2 + Math.cos(angle) * r * 1.7, H / 2 + Math.sin(angle) * r]];
  }));
  return s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'mindmap', role: 'img' },
    ...data.edges.filter(([a, b]) => at.has(a) && at.has(b)).map(([a, b]) => s('line', { x1: at.get(a)[0], y1: at.get(a)[1], x2: at.get(b)[0], y2: at.get(b)[1] })),
    ...data.nodes.map((name) => {
      const [x, y] = at.get(name);
      const g = s('g', { tabindex: 0 }, s('circle', { cx: x, cy: y, r: 6 }), s('text', { x, y: y - 10, 'text-anchor': 'middle' }, document.createTextNode(name.slice(0, 22))));
      g.addEventListener('click', () => open(name));
      return g;
    }));
}

export function createKnowledgeViews({ t, state, drafts, render, field, button, card, act, api }) {
  const open = (title) => {
    const note = state.notes.find((n) => n.title === title);
    drafts.set('nt-title', title); drafts.set('nt-body', note?.body ?? ''); render();
  };
  return () => [
    state.proposals.length ? card(t('proposalsTitle'), h('p', { class: 'mute' }, t('proposalsNote')), state.proposals.map((p) => h('div', { class: 'row' }, h('span', { class: 'text' }, p.text),
      button(t('approve'), () => act('proposal.accept', { id: p.id }), 'primary'), button(t('reject'), () => act('proposal.reject', { id: p.id }))))) : null,
    card(t('distillTitle'), h('p', { class: 'mute' }, t('distillNote')), h('div', { class: 'row' },
      button(t('distillFacts'), () => act('memory.distill', {})), button(t('weeklyTopics'), () => act('memory.weekly', {})))),
    card(t('wikiTitle'), h('p', { class: 'mute' }, t('wikiNote')),
      h('div', { class: 'chips' }, state.notes.slice(0, 40).map((n) => button(n.title, () => open(n.title), 'chip'))),
      field('nt-title', 'input', { placeholder: t('noteTitle') }), field('nt-body', 'textarea', { rows: 6, placeholder: t('noteBody') }),
      h('div', { class: 'row' }, button(t('save'), () => act('note.save', { title: drafts.get('nt-title'), body: drafts.get('nt-body') }), 'primary'),
        state.notes.some((n) => n.title === drafts.get('nt-title')) && button(t('remove'), () => { if (confirm(t('sure'))) act('note.remove', { id: state.notes.find((n) => n.title === drafts.get('nt-title')).id }, () => { drafts.delete('nt-title'); drafts.delete('nt-body'); }); }),
        button(t('syncFolder'), async () => { try { const r = await api('note.sync', {}); alert(`${t('synced')} ${r.read} ← → ${r.written}\n${r.dir}`); render(); } catch (e) { alert(e.message); } })),
      state.noteGraph.nodes.length > 1 ? graph(state.noteGraph, open) : null),
    card(t('activityTitle'), h('div', { class: 'row nowrap' }, field('act-q', 'input', { placeholder: t('search') }),
      button(t('search'), async () => { try { const r = await api('activity.search', { q: drafts.get('act-q') }); drafts.set('act-res', r.rows); render(); } catch (e) { alert(e.message); } })),
      (drafts.get('act-res') ?? []).map((x) => h('details', {}, h('summary', {}, `#${x.id} · ${x.created_at.slice(0, 10)} · ${x.prompt.slice(0, 80)}`), h('div', { class: 'text' }, x.result))),
      drafts.has('act-res') && !drafts.get('act-res').length && h('p', { class: 'mute' }, t('noResults'))),
  ];
}
