// قوايم المتابعة: إضافة وتعديل وفلترة ومجاميع، وتصدير واستيراد CSV، وسؤال الوكيل عنها.
import { h } from './dom.js';
import { chart } from './data.js';

export const PRESET_IDS = [['tasks', 'مشاريع ومهام'], ['team', 'متابعة مهام فريق'], ['clients', 'عملاء ومتابعة'], ['jobs', 'طلبات الشغل'], ['reading', 'قراءتي'], ['money', 'فواتير ومصروفات'], ['manuscripts', 'النسخ الخطية'], ['family', 'شجرة العيلة'], ['vocab', 'مفردات للمذاكرة'], ['content', 'خطة المحتوى'], ['quran', 'مراجعة الحفظ']];

// كل سطر ليه تاريخ ومش في آخر حالة: المتأخر الأول، ساعة لكل بند من 9 الصبح.
export function dayPlan(boards, today) {
  const due = [];
  for (const b of boards) {
    const date = b.fields.find((f) => f.type === 'date'); const status = b.fields.find((f) => f.type === 'status');
    if (!date) continue;
    for (const r of b.rows) if (r[date.name] && r[date.name] <= today && !(status && r[status.name] === status.options.at(-1))) due.push({ date: r[date.name], title: r[b.fields[0].name], board: b.name });
  }
  return due.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 9).map((x, i) => ({ ...x, time: `${String(9 + i).padStart(2, '0')}:00` }));
}
const ics = (plan, today) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//wokala//AR', ...plan.flatMap((x, i) => ['BEGIN:VEVENT', `UID:${today}-${i}@wokala`, `DTSTAMP:${today.replaceAll('-', '')}T000000`, `DTSTART:${today.replaceAll('-', '')}T${x.time.replace(':', '')}00`, 'DURATION:PT1H', `SUMMARY:${String(x.title).replace(/[\r\n,;\\]/g, ' ')}`, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');

export function createRecordViews({ t, state, drafts, render, field, button, card, act, token }) {
  const select = (list, value, onchange) => {
    const el = h('select', { class: 'narrow', onchange: (e) => onchange(e.target.value) }, list.map(([v, label]) => h('option', { value: v }, label)));
    el.value = value ?? list[0]?.[0] ?? '';
    return el;
  };
  const input = (col, value, key) => {
    if (col.type === 'status') return select(col.options.map((o) => [o, o]), value, (v) => drafts.set(key, v));
    const el = h('input', { type: col.type === 'date' ? 'date' : col.type === 'number' ? 'number' : 'text', step: 'any', value: value ?? '', placeholder: col.name, title: col.name, oninput: (e) => drafts.set(key, e.target.value) });
    return el;
  };
  const download = async (b) => {
    const res = await fetch(`/api/board.csv?id=${b.id}`, { headers: { 'x-ui-token': token } });
    if (!res.ok) return alert((await res.json()).error);
    h('a', { href: URL.createObjectURL(await res.blob()), download: `${b.name}.csv` }).click();
  };

  return () => {
    const boards = state.boards;
    const current = boards.find((b) => String(b.id) === drafts.get('board')) ?? boards[0];
    const make = card(t('boardNew'), h('div', { class: 'chips' }, PRESET_IDS.map(([id, label]) => button(label, () => act('board.create', { preset: id }), 'chip'))),
      h('div', { class: 'row' }, field('bd-name', 'input', { placeholder: t('boardName') }), field('bd-cols', 'input', { placeholder: t('boardCols') }),
        button(t('save'), () => act('board.create', { name: drafts.get('bd-name'), columns: drafts.get('bd-cols') }, () => { drafts.delete('bd-name'); drafts.delete('bd-cols'); }))));
    if (!current) return [make];
    const today = new Date().toLocaleDateString('en-CA');
    const second = ['قرار المراجع الأول', 'قرار المراجع التاني'];
    const clash = second.every((n) => current.fields.some((c) => c.name === n)) ? current.rows.filter((r) => r[second[0]] && r[second[1]] && r[second[0]] !== r[second[1]]) : null;
    const clashCard = clash && card('خلافات المراجعين', !clash.length ? h('p', { class: 'mute' }, 'مفيش خلاف في الصفوف اللي اتراجعت من الاتنين.') : h('ul', {}, ...clash.map((r) => h('li', {}, `${r[current.fields[0].name]}: ${r[second[0]]} / ${r[second[1]]}`))));
    const plan = dayPlan(boards, today);
    const planCard = card(t('dayTitle'), h('p', { class: 'mute' }, t('dayNote')), !plan.length && h('p', { class: 'mute' }, t('dayEmpty')),
      h('ul', {}, plan.map((x) => h('li', {}, `${x.time} — ${x.title} (${x.board}، ${x.date})`))),
      plan.length ? button(t('dayIcs'), () => h('a', { href: URL.createObjectURL(new Blob([ics(plan, today)], { type: 'text/calendar' })), download: 'يومي.ics' }).click()) : null);

    const editing = current.rows.find((r) => String(r.id) === drafts.get('row'));
    const key = (col) => `r-${current.id}-${editing?.id ?? 'new'}-${col.name}`;
    const clear = () => { current.fields.forEach((col) => drafts.delete(key(col))); drafts.delete('row'); };
    const form = current.fields.map((col) => input(col, drafts.get(key(col)) ?? editing?.[col.name], key(col)));
    const saveRow = () => act('board.save', { boardId: current.id, id: editing?.id, data: Object.fromEntries(current.fields.map((col, i) => [col.name, form[i].value])) }, clear);

    const status = current.fields.find((col) => col.type === 'status');
    const filter = drafts.get('bd-filter') ?? '';
    const q = drafts.get('bd-q') ?? '';
    const shown = current.rows.filter((r) => (!filter || !status || r[status.name] === filter) && (!q || current.fields.some((col) => String(r[col.name]).includes(q))));
    const number = current.fields.find((col) => col.type === 'number');
    const sums = status && current.rows.length ? status.options.map((o) => [o, current.rows.filter((r) => r[status.name] === o).reduce((n, r) => n + (number ? Number(r[number.name]) || 0 : 1), 0)]) : null;
    const file = h('input', { type: 'file', accept: '.csv', class: 'hidden', onchange: async (e) => act('board.import', { id: current.id, text: await e.target.files[0].text() }) });

    return [...(clashCard ? [clashCard] : []),
      h('div', { class: 'chips' }, boards.map((b) => button(`${b.name} (${b.rows.length})`, () => { drafts.set('board', String(b.id)); drafts.delete('row'); drafts.delete('bd-filter'); render(); }, `chip ${b.id === current.id ? 'primary' : ''}`))),
      card(current.name, h('div', { class: 'row' }, form, button(editing ? t('save') : t('addRow'), saveRow, 'primary'), editing && button(t('cancel'), () => { clear(); render(); })),
        h('div', { class: 'row' }, h('input', { type: 'search', placeholder: t('search'), value: q, onchange: (e) => { drafts.set('bd-q', e.target.value); render(); } }),
          status && select([['', t('all')], ...status.options.map((o) => [o, o])], filter, (v) => { drafts.set('bd-filter', v); render(); })),
        button('اطبع أو احفظ PDF', () => window.print()),
        h('div', { class: 'scroll print' }, h('table', { class: 'grid' }, h('tr', {}, current.fields.map((col) => h('th', {}, col.name)), h('th', {})),
          shown.slice(0, 300).map((r) => h('tr', {}, current.fields.map((col) => h('td', {}, r[col.name])),
            h('td', {}, button(t('edit'), () => { drafts.set('row', String(r.id)); render(); }, 'chip'), button(t('remove'), () => { if (confirm(t('sure'))) act('board.removeRow', { id: r.id }); }, 'chip')))))),
        sums && h('div', {}, h('p', { class: 'mute' }, number ? `${t('sumOf')} ${number.name}` : t('countOf')), chart(sums, 'bar')),
        h('div', { class: 'row' }, button('CSV', () => download(current)), button(t('importCsv'), () => file.click()), file,
          button(t('dropBoard'), () => { if (confirm(t('sure'))) act('board.drop', { id: current.id }); }, 'danger'))),
      card(t('fillTitle'), h('p', { class: 'mute' }, t('fillNote')), h('div', { class: 'row' },
        select(current.fields.map((c) => [c.name, c.name]), drafts.get('bd-col'), (v) => drafts.set('bd-col', v)),
        field('bd-how', 'input', { placeholder: t('fillHow') }),
        h('label', {}, h('input', { type: 'checkbox', checked: drafts.get('bd-all') === true, onchange: (e) => drafts.set('bd-all', e.target.checked) }), ' كل الصفوف الفاضية (لحد 400)'),
        button(t('fillRun'), () => { if (confirm(t('askBoardConfirm'))) act('board.fill', { id: current.id, column: drafts.get('bd-col') ?? current.fields[0].name, instruction: drafts.get('bd-how'), all: drafts.get('bd-all') === true }); }, 'primary'))),
      card(t('askBoard'), h('p', { class: 'mute' }, t('askBoardNote')), field('bd-ask', 'textarea', { rows: 2, placeholder: t('askBoardHint') }),
        button(t('send'), () => { if (confirm(t('askBoardConfirm'))) act('board.ask', { id: current.id, question: drafts.get('bd-ask') }, () => drafts.delete('bd-ask')); }, 'primary')),
      planCard, make,
    ];
  };
}
