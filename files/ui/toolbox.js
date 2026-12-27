// شاشة «الأدوات»: مهام الكتاب الكامل، وصندوق الأدوات، وخريطة ذهنية وبطاقات من النتايج.
import { h } from './dom.js';
import { TOOL_GROUPS, buildPrompt } from './tooldata.js';

const OPS = ['summary', 'proofread', 'translate_en', 'translate_ar', 'names', 'cards', 'questions'];

export function createToolbox({ t, act, render, field, button, card, getState, drafts, go }) {
  const select = (key, options) => {
    const el = h('select', { id: key, onchange: (e) => { drafts.set(key, e.target.value); render(); } }, options.map(([v, l]) => h('option', { value: v }, l)));
    if (drafts.has(key)) el.value = drafts.get(key);
    return el;
  };
  const box = (key, label) => h('label', {}, h('input', { type: 'checkbox', checked: drafts.get(key) ?? false, onchange: (e) => drafts.set(key, e.target.checked) }), ' ', label);
  const hasLocal = () => getState().packs.some((p) => p.id === 'local-llm' && p.installed);
  const practiceBox = () => h('div', { class: 'row' }, box('tool-practice', t('practice')), hasLocal() && box('use-local', t('useLocal')));

  function longJobs() {
    const state = getState();
    if (!state.books.length) return card(t('jobTitle'), h('p', { class: 'mute' }, t('jobNoBooks')));
    const book = select('job-book', state.books.map((b) => [String(b.id), `${b.title} (${b.pages})`]));
    const op = select('job-op', OPS.map((o) => [o, t(`op_${o}`)]));
    const from = field('job-from', 'input', { type: 'number', min: 1, class: 'narrow', placeholder: '1' });
    const to = field('job-to', 'input', { type: 'number', min: 1, class: 'narrow' });
    return card(t('jobTitle'), h('p', { class: 'mute' }, t('jobNote')),
      h('label', {}, t('statBooks'), book), h('label', {}, t('jobOp'), op),
      h('div', { class: 'row' }, h('label', {}, t('fromPage'), from), h('label', {}, t('toPage'), to)), practiceBox(),
      button(t('jobStart'), () => act('job.start', { bookId: book.value, op: op.value, from: from.value, to: to.value, practice: drafts.get('tool-practice') === true, local: drafts.get('use-local') === true }, () => go('home')), 'primary'));
  }

  function toolbox() {
    const open = drafts.get('tool-open');
    const tool = TOOL_GROUPS.flatMap(([, tools]) => tools).find((x) => x.id === open);
    const search = field('tool-search', 'input', { type: 'search', placeholder: t('toolSearch') });
    search.addEventListener('input', () => render());
    const q = (drafts.get('tool-search') ?? '').trim();
    const form = () => {
      const inputs = tool.fields.map((f, i) => {
        const key = `tool-${tool.id}-${i}`;
        const label = f.replace(/[*؟]/g, '') + (f.endsWith('؟') ? ` (${t('optional')})` : '');
        return h('label', {}, label, field(key, f.includes('*') ? 'textarea' : 'input', f.includes('*') ? { rows: 5 } : {}));
      });
      const run = () => {
        const values = tool.fields.map((_, i) => drafts.get(`tool-${tool.id}-${i}`) ?? '');
        let prompt;
        try { prompt = buildPrompt(tool, values); } catch (e) { alert(e.message); return; }
        act('task.submit', { prompt, mode: tool.mode, practice: drafts.get('tool-practice') === true, local: drafts.get('use-local') === true }, () => { values.forEach((_, i) => drafts.delete(`tool-${tool.id}-${i}`)); drafts.delete('tool-open'); go('home'); });
      };
      return card(tool.title, tool.warn && h('p', { class: 'warnline' }, tool.warn), inputs, practiceBox(),
        h('div', { class: 'row' }, button(t('jobStart'), run, 'primary'), button(t('cancel'), () => { drafts.delete('tool-open'); render(); })));
    };
    return [
      tool && form(),
      card(t('toolboxTitle'), h('p', { class: 'mute' }, t('toolboxNote')), search,
        TOOL_GROUPS.map(([group, tools]) => {
          const found = tools.filter((x) => !q || x.title.includes(q) || group.includes(q));
          return found.length && h('div', {}, h('h3', {}, group), h('div', { class: 'chips' }, found.map((x) => button(x.title, () => { drafts.set('tool-open', x.id); render(); window.scrollTo(0, 0); }, 'chip'))));
        })),
    ];
  }

  return { view: () => [longJobs(), ...toolbox()] };
}

// خريطة ذهنية من قايمة متداخلة: شجرة بعناصر DOM.
export function mindmap(source) {
  const nodes = String(source).split('\n').map((l) => l.match(/^(\s*)[-*•]\s+(.*)$/)).filter(Boolean).map((m) => ({ depth: m[1].replace(/\t/g, '  ').length, text: m[2].replace(/\*\*/g, ''), kids: [] }));
  if (nodes.length < 3 || !nodes.some((n) => n.depth > 0)) return null;
  const root = { depth: -1, kids: [] }; const stack = [root];
  for (const node of nodes) {
    while (stack.at(-1).depth >= node.depth) stack.pop();
    stack.at(-1).kids.push(node); stack.push(node);
  }
  const branch = (list) => h('ul', {}, list.map((n) => h('li', {}, h('span', {}, n.text), n.kids.length > 0 && branch(n.kids))));
  return h('div', { class: 'mindmap' }, branch(root.kids));
}

// بطاقات مذاكرة من سطور «سؤال | إجابة».
export function parseCards(source) {
  return String(source).split('\n').map((l) => l.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').split('|').map((x) => x.trim()))
    .filter((p) => p.length === 2 && p[0] && p[1] && !/^[-:]+$/.test(p[0])).map(([q, a]) => ({ q, a }));
}

export function flashcards(source, { t, key, store, render }) {
  const cards = parseCards(source);
  if (cards.length < 2) return null;
  const session = store.get(key);
  if (!session) return h('button', { type: 'button', onclick: () => { store.set(key, { queue: cards.map((_, i) => i), shown: false, known: 0 }); render(); } }, `${t('review_cards')} (${cards.length})`);
  const answer = (knew) => {
    const i = session.queue.shift();
    if (knew) session.known++; else session.queue.push(i);
    session.shown = false; render();
  };
  const current = cards[session.queue[0]];
  return h('div', { class: 'flash' }, h('div', { class: 'mute' }, `${session.known} / ${cards.length}`),
    !current ? h('strong', {}, t('cardsDone')) : [
      h('div', { class: 'quote' }, current.q), session.shown && h('div', { class: 'text' }, current.a),
      h('div', { class: 'row' }, !session.shown
        ? h('button', { type: 'button', class: 'primary', onclick: () => { session.shown = true; render(); } }, t('showAnswer'))
        : [h('button', { type: 'button', class: 'primary', onclick: () => answer(true) }, t('knew')), h('button', { type: 'button', onclick: () => answer(false) }, t('again'))]),
    ],
    h('button', { type: 'button', onclick: () => { store.delete(key); render(); } }, t('cancel')));
}
