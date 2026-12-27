// الواجهة. كل نص جاي من وكيل أو ملف بيتحط بـ textContent، مفيش innerHTML.
import { TEXT } from './i18n.js';
import qrcode from './qr.js';
import { h, icon } from './dom.js';
import { createLibraryViews } from './library.js';
import { createAssistViews } from './assist.js';
import { createPackViews } from './packs.js';
import { createToolViews } from './tools.js';
import { markdown } from './markdown.js';
import { createToolbox, mindmap, flashcards } from './toolbox.js';
import { createResearchViews } from './research.js';
import { createDataViews, chart } from './data.js';
import { providerCards, engineSelect } from './providers.js';
import { createGoalViews } from './goals.js';
import { createAutomationViews } from './automation.js';
import { createMoreViews } from './more.js';
import { createChessViews } from './chess.js';
import { createRecordViews } from './records.js';
import { createKnowledgeViews } from './knowledge.js';
import { createTeamViews } from './team.js';
import { createToolkitViews } from './toolkit.js';
import { createImageLab } from './imagelab.js';
import { createSubtitleViews } from './subtitles.js';
import { createBoardViews } from './board.js';
import { createFolderViews } from './folders.js';
import { createStudioViews, designSource } from './studio.js';
import { dictateButton, commandPalette, agenda, featureGuide } from './extras.js';
import { startTour, tourRunning, CHAPTERS } from './tour.js';
import { connectionGuides, spotlight } from './guides.js';
import { createDailyViews, applyAccent } from './daily.js';
import { createWorkshop } from './workshop.js';

let pairing = null; // بيتعرض على الشاشة بس، ومابيتخزنش

function qrImage(value) {
  const qr = qrcode(0, 'M');
  qr.addData(value);
  qr.make();
  return h('img', { class: 'qr', alt: 'QR', src: qr.createDataURL(5, 12) });
}

const token = new URLSearchParams(location.hash.slice(1)).get('t') || sessionStorage.getItem('t') || '';
sessionStorage.setItem('t', token);
history.replaceState(null, '', location.pathname);

let lang = localStorage.getItem('lang') || 'ar';
let view = 'home';
let state = null;
let offline = false;
let quota = null;
let office = null;
let officeLoading = null;
const drafts = new Map(); // الكتابة ماتضيعش لما الشاشة تتحدّث
const t = (k) => TEXT[lang][k] ?? k;

function field(key, tag = 'input', props = {}) {
  const el = h(tag, { id: key, ...props });
  if (drafts.has(key)) el.value = drafts.get(key);
  el.addEventListener('input', () => drafts.set(key, el.value));
  return el;
}

// أثناء الدليل التفاعلي كل الطلبات بتروح لبيانات تجريبية، وبعده كل حاجة بترجع زي ما كانت.
let touring = false;
async function playTour(from) {
  if (tourRunning()) return;
  const before = { view, split, drafts: new Map(drafts) };
  await startTour({
    from,
    show: async (v) => { view = v; render(); },
    refresh: () => refresh(),
    enter: async () => {
      await api('tour.start', {});
      touring = true; split = null; drafts.clear();
      await refresh();
      return async () => {
        touring = false;
        await api('tour.end', {});
        drafts.clear();
        for (const [k, v] of before.drafts) drafts.set(k, v);
        view = before.view; split = before.split;
        await refresh();
      };
    },
  }).catch((e) => alert(e.message));
}

async function api(name, body) {
  const res = await fetch(`/api/${name}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'x-ui-token': token, 'content-type': 'application/json', ...(touring && !name.startsWith('tour.') ? { 'x-tour': '1' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

async function act(name, body, after) {
  try { const out = await api(name, body); after?.(out); await refresh(); } catch (e) { alert(e.message); }
}

const button = (label, onclick, cls) => h('button', { type: 'button', class: cls, onclick }, label);
const pill = (status) => h('span', { class: `pill ${status}` }, t(status));
const card = (title, ...kids) => h('section', { class: 'card' }, title && h('h2', {}, title), ...kids);
const text = (s, cls = 'text') => h('div', { class: cls }, s ?? '');
const agentName = (id) => state.agents.find((a) => a.id === id)?.name ?? id;
const when = (seconds) => new Date(seconds).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-GB');

function sendTask(prompt, practice, mode) {
  return act('task.submit', { prompt, practice, mode, goal: drafts.get('use-goal') || null, local: drafts.get('use-local') === true, engine: drafts.get('use-engine') || null }, () => drafts.delete('prompt'));
}

const library = createLibraryViews({ t, api, act, render: () => render(), field, button, card, getState: () => state, token, drafts });

const assist = createAssistViews({ t, act, api, render: () => render(), field, button, card, getState: () => state, drafts, lang: () => lang, token });
const packViews = createPackViews({ t, act, render: () => render(), field, button, card, getState: () => state, drafts, token });
const toolViews = createToolViews({ t, api, render: () => render(), field, button, card, getState: () => state, drafts, exportWord: (...x) => library.exportWord(...x) });
const toolbox = createToolbox({ t, act, render: () => render(), field, button, card, getState: () => state, drafts, go: (v) => { view = v; render(); } });
const research = createResearchViews({ t, api, act, render: () => render(), field, button, card, getState: () => state, drafts });
const dataViews = createDataViews({ t, render: () => render(), field, button, card, drafts, token, getState: () => state });
const more = Object.fromEntries(['chat', 'club', 'city', 'vault', 'lab', 'windows'].map((k) => [k, () => createMoreViews({ t, state, drafts, field, button, card, act, api, refresh, render, token })[k]()]));
const workshop = createWorkshop({ getState: () => state, token, api, refresh: () => refresh(), render: () => render(), field, button, card, drafts });
const hiddenScreens = () => { try { return JSON.parse(localStorage.getItem('hiddenScreens') || '[]'); } catch { return []; } };
// الإعدادات والدليل ما يتخبّوش عشان ترجّع اللي خبّيته.
const HIDEABLE = ['books', 'quotes', 'compare', 'research', 'lists', 'daily', 'files', 'studio', 'folders', 'tools', 'lab', 'voice', 'whiteboard', 'windows', 'goals', 'machine', 'chrome', 'accounts', 'schedules', 'toolkit', 'brains', 'packs', 'quota', 'city', 'chess', 'phone', 'club', 'vault', 'links'];
const reviews = new Map();
const checks = new Map(); // نتيجة التحقق من نقول رد Claude

const views = {
  memory: () => [
    h('div', { class: 'row nowrap' }, h('label', {}, t('projectOpen')), field('pj-name', 'input', { placeholder: state.project || t('projectNone') }),
      button(t('open'), () => act('project.open', { name: drafts.get('pj-name') }, () => drafts.delete('pj-name'))), state.project && h('span', { class: 'pill' }, state.project)),
    ...assist.memory(),
    ...createKnowledgeViews({ t, state, drafts, render: () => render(), field, button, card, act, api })(),
  ],
  voice: () => packViews.voice(),
  compare: () => toolViews.compare(),
  tools: () => toolbox.view(),
  research: () => research.view(),
  files: () => [workshop.word(), ...[dataViews.view()].flat(), ...createImageLab({ t, render: () => render(), field, button, card, drafts })(), createSubtitleViews({ t, render: () => render(), field, button, card, token })()],
  packs: () => packViews.packs(),
  schedules: () => [...assist.schedules(), agenda({ t, act, button, card, getState: () => state }), workshop.month()],
  books: () => library.books(),
  quotes: () => library.quotes(),

  home() {
    const stat = (value, label, go) => h('button', { type: 'button', class: 'stat', onclick: () => { view = go; render(); } }, h('b', {}, String(value)), h('span', {}, label));
    return [
      h('div', { class: 'stats' },
        stat(state.books.length, t('statBooks'), 'books'), stat(state.quotes.length, t('statQuotes'), 'quotes'),
        stat(state.approvals.length, t('statApprovals'), 'approvals'), stat(state.tasks.filter((x) => x.status === 'running' || x.status === 'queued').length, t('statRunning'), 'office')),
      assist.composer(sendTask),
      engineSelect({ t, state, drafts }),
      state.goals.length > 0 && h('label', {}, 'بتخدم هدف: ', ((el) => { el.value = drafts.get('use-goal') ?? ''; return el; })(h('select', { onchange: (e) => drafts.set('use-goal', e.target.value) }, [h('option', { value: '' }, 'من غير هدف'), ...state.goals.map((g) => h('option', { value: g.id }, g.text.slice(0, 60)))]))),
      dictateButton({ t, button, token, getState: () => state, onText: (text) => { drafts.set('prompt', `${drafts.get('prompt') ?? ''} ${text}`.trim()); render(); } }),
      !state.tasks.length && h('p', { class: 'mute' }, t('noTasks')),
      ...state.tasks.map((task) => {
        const steps = state.steps.filter((s) => s.task_id === task.id);
        const review = task.review ? JSON.parse(task.review) : null;
        return card(null,
          h('div', { class: 'row' }, pill(task.status), h('strong', { class: 'text' }, task.prompt), task.mode !== 'full' && h('span', { class: 'pill' }, t(`mode_${task.mode}`)), task.engine === 'practice' && h('span', { class: 'pill' }, t('practice')),
            ['queued', 'running'].includes(task.status) && button(t('cancel'), () => act('task.cancel', { id: task.id })),
            ['failed', 'stopped'].includes(task.status) && button(t('retry'), () => act('task.retry', { id: task.id }))),
          task.error && text(task.error, 'text mute'),
          ['queued', 'running'].includes(task.status) && h('div', { class: 'row nowrap' }, field(`steer-${task.id}`, 'input', { placeholder: 'وجّه الفريق وهو شغال...' }),
            button('وجّه', () => act('task.steer', { id: task.id, note: drafts.get(`steer-${task.id}`) }, () => drafts.delete(`steer-${task.id}`)))),
          steps.some((s) => s.output) && h('details', { id: `fork-${task.id}`, open: drafts.has(`open-steps-${task.id}`), ontoggle: (e) => (e.target.open ? drafts.set(`open-steps-${task.id}`, '1') : drafts.delete(`open-steps-${task.id}`)) },
            h('summary', {}, `خطوات الشغل (${steps.length})`),
            ...steps.filter((s) => s.output).map((s) => h('div', {}, h('strong', {}, state.agents.find((x) => x.id === s.agent_id)?.name ?? s.agent_id), text(s.output.slice(0, 1500), 'text mute'),
              button('فرّع من هنا', () => act('task.fork', { step: s.id, prompt: drafts.get(`follow-${task.id}`), practice: task.engine === 'practice' }, () => drafts.delete(`follow-${task.id}`)))))),
          task.result && h('div', {}, h('h3', {}, t('result')),
            drafts.has(`edit-${task.id}`)
              ? [field(`edit-${task.id}`, 'textarea', { rows: 14 }), h('div', { class: 'row' },
                button(t('save'), () => act('task.edit', { id: task.id, result: drafts.get(`edit-${task.id}`) }, () => drafts.delete(`edit-${task.id}`)), 'primary'),
                button(t('cancel'), () => { drafts.delete(`edit-${task.id}`); render(); }))]
              : markdown(task.result),
            designSource(task.result) && h('div', {},
              button(drafts.has(`see-${task.id}`) ? 'اقفل المعاينة' : 'اعرض المعاينة', () => { if (drafts.has(`see-${task.id}`)) drafts.delete(`see-${task.id}`); else drafts.set(`see-${task.id}`, '1'); render(); }),
              drafts.has(`see-${task.id}`) && h('iframe', { class: 'design', sandbox: '', referrerpolicy: 'no-referrer', title: 'معاينة', src: `/preview?task=${task.id}&t=${encodeURIComponent(token)}` })),
            state.packs.some((p) => p.id === 'voice-tts' && p.installed) && button('اسمع النتيجة', async () => {
              const res = await fetch('/api/tts', { method: 'POST', headers: { 'x-ui-token': token }, body: JSON.stringify({ text: task.result.slice(0, 1500) }) });
              if (!res.ok) return alert((await res.json()).error);
              new Audio(URL.createObjectURL(await res.blob())).play();
            }),
            mindmap(task.result), flashcards(task.result, { t, key: task.id, store: reviews, render }),
            h('div', { class: 'row' }, ['docx', 'pdf', 'pptx'].map((f) => button(t(`dl_${f}`), () => library.exportWord({ task: task.id, format: f }, `مهمة-${task.id}.${f}`))),
            button(t('copy'), () => navigator.clipboard.writeText(task.result).then(() => alert(t('copied')))),
            // الزر بيظهر بس لو ويندوز فيه صوت عربي، وده نطق الجهاز مش صوت «Mostafa».
            arabicVoice() && button(t(speechSynthesis.speaking ? 'speakStop' : 'speak'), () => speak(task.result)),
            button(t('reuse'), () => { drafts.set('prompt', task.prompt); drafts.set('mode', task.mode); render(); window.scrollTo(0, 0); }),
            button(t('edit'), () => { drafts.set(`edit-${task.id}`, task.result); render(); }),
            button(task.rating === 1 ? '👍 ✓' : '👍', () => act('task.rate', { id: task.id, rating: task.rating === 1 ? 0 : 1 })),
            button(task.rating === -1 ? '👎 ✓' : '👎', () => act('task.rate', { id: task.id, rating: task.rating === -1 ? 0 : -1 })),
            // بيفتح برنامج البريد أو واتساب بالنص جاهز، وإنت اللي بتختار وتبعت.
            h('a', { class: 'btn', href: `mailto:?body=${encodeURIComponent(task.result.slice(0, 1800))}` }, t('toMail')),
            h('a', { class: 'btn', href: `https://wa.me/?text=${encodeURIComponent(task.result.slice(0, 1800))}`, target: '_blank', rel: 'noreferrer noopener' }, t('toWhatsapp'))),
            h('div', { class: 'row nowrap' }, field(`follow-${task.id}`, 'input', { placeholder: t('followHint') }),
              button(t('followUp'), () => act('task.followup', { id: task.id, prompt: drafts.get(`follow-${task.id}`), practice: task.engine === 'practice' }, () => drafts.delete(`follow-${task.id}`))))),
          assist.sources(task),
          review && h('div', {}, h('h3', {}, t('review')), review.verdict === 'unclear' && text(t('unclear')), text(review.notes, 'text mute'),
            review.verified.length ? h('div', {}, h('strong', {}, t('verified')), h('ul', {}, review.verified.map((x) => h('li', {}, String(x))))) : null,
            review.assumed.length ? h('div', {}, h('strong', {}, t('assumed')), h('ul', {}, review.assumed.map((x) => h('li', {}, String(x))))) : null),
          steps.length > 0 && h('details', { open: task.status === 'running', id: `steps-${task.id}` }, h('summary', {}, `${t('steps')} (${steps.length})`),
            steps.map((s) => h('div', { class: 'card' }, h('div', { class: 'row' }, h('strong', {}, agentName(s.agent_id)), pill(s.status), h('span', { class: 'mute' }, s.engine), s.status === 'running' ? button('وقّف العامل ده', () => act('step.stop', { id: s.id })) : null), s.output && markdown(s.output)))));
      }),
    ];
  },

  approvals() {
    return [
      !state.approvals.length && h('p', { class: 'mute' }, t('noApprovals')),
      ...state.approvals.map((a) => card(`${agentName(a.agent_id)}: ${a.title}`, h('div', { class: 'mute' }, a.kind), a.detail && a.detail !== 'null' && text(a.detail, 'text mute'),
        h('div', { class: 'row' },
          button(t('once'), () => act('approval.decide', { id: a.id, decision: 'once' }), 'primary'),
          !['execute', 'delete', 'move', 'other', 'plan'].includes(a.kind) && button(t('always'), () => act('approval.decide', { id: a.id, decision: 'always' })),
          button(t('reject'), () => act('approval.decide', { id: a.id, decision: 'reject' }))))),
      state.undos.length > 0 && card(t('undoTitle'), state.undos.map((x) => h('div', { class: 'row' }, h('span', { class: 'text', dir: 'ltr' }, x.files.join(' | ')), button(t('undoRun'), () => act('undo.restore', { id: x.id }))))),
      card(t('rules'), !state.rules.length && h('p', { class: 'mute' }, t('noRules')),
        state.rules.map((r) => h('div', { class: 'row' }, h('span', { class: 'text' }, `${agentName(r.agent_id)} — ${r.kind}: ${r.title}`), button(t('revoke'), () => act('rule.revoke', { id: r.id }))))),
    ];
  },

  team() {
    const stats = (id) => {
      const s = state.stats.find((x) => x.agent_id === id);
      return s && h('span', { class: 'mute' }, `${s.total} ${t('stepsUnit')} · ${s.failed} ${t('failedUnit')} · ${s.seconds ?? 0} ${t('secondsUnit')}`);
    };
    const id = field('a-id'); const name = field('a-name'); const ins = field('a-ins', 'textarea', { rows: 3 });
    const pick = (key, values, label) => {
      const el = field(key, 'select'); el.append(...values.map((v) => h('option', { value: v }, label ? t(v) : v)));
      if (drafts.has(key)) el.value = drafts.get(key); return el;
    };
    const role = pick('a-role', ['worker', 'manager', 'reviewer'], true);
    const engine = pick('a-engine', ['agy', 'auto', 'claude', 'practice', 'local', ...state.providers.map((p) => `api:${p.id}`)]);
    const boxes = ['read', 'search', 'fetch', 'edit', 'execute', 'delete'].map((k) => {
      const c = h('input', { type: 'checkbox', value: k, checked: (drafts.get('a-perms') ?? []).includes(k) });
      c.addEventListener('change', () => drafts.set('a-perms', boxes.filter((b) => b.c.checked).map((b) => b.k)));
      return { k, c };
    });
    const load = (a) => {
      for (const [k, v] of Object.entries({ 'a-id': a.id, 'a-name': a.name, 'a-ins': a.instructions, 'a-role': a.role, 'a-engine': a.engine, 'a-perms': JSON.parse(a.permissions) })) drafts.set(k, v);
      render();
    };
    const file = h('input', { type: 'file', accept: '.json', onchange: async (e) => {
      try { await act('team.import', { agents: JSON.parse(await e.target.files[0].text()) }); } catch (err) { alert(err.message); }
    } });
    return [
      card(t('hireLine'), h('p', { class: 'mute' }, t('hireLineNote')), h('div', { class: 'row nowrap' }, field('hire-line', 'input', { placeholder: t('hireLineHint') }),
        button(t('hire'), () => act('agent.hire', { line: drafts.get('hire-line') }, () => drafts.delete('hire-line')), 'primary'))),
      assist.specialists(),
      ...createTeamViews({ t, state, drafts, render: () => render(), field, button, card, act })(),
      ...state.agents.map((a) => card(a.name, h('div', { class: 'row' }, stats(a.id), h('span', { class: 'pill' }, t(a.role)), h('span', { class: 'pill' }, a.engine), h('span', { class: 'mute' }, JSON.parse(a.permissions).join('، '))),
        text(a.instructions), h('div', { class: 'row' }, button(t('edit'), () => load(a)), button(t('remove'), () => act('agent.remove', { id: a.id }))))),
      card(t('hire'),
        h('label', {}, t('id'), id), h('label', {}, t('name'), name), h('label', {}, t('role'), role), h('label', {}, t('engine'), engine), h('label', {}, t('instructions'), ins),
        h('div', { class: 'row' }, t('perms'), boxes.map(({ k, c }) => h('label', {}, c, ' ', k))),
        button(t('save'), () => act('agent.save', { id: id.value, name: name.value, role: role.value, engine: engine.value, instructions: ins.value, permissions: boxes.filter((b) => b.c.checked).map((b) => b.k) },
          () => ['a-id', 'a-name', 'a-ins', 'a-role', 'a-engine', 'a-perms'].forEach((k) => drafts.delete(k))), 'primary')),
      card(null, h('div', { class: 'row' }, button(t('exportTeam'), () => {
        const data = state.agents.map((a) => ({ ...a, permissions: JSON.parse(a.permissions) }));
        const link = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), download: 'wokala-team.json' });
        link.click();
      }), h('label', {}, t('importTeam'), ' ', file))),
    ];
  },

  brains() {
    const extraCards = providerCards({ t, state, drafts, field, button, card, act, api });
    const brain = field('brain', 'select');
    brain.append(...Object.entries(state.brains).map(([k, b]) => h('option', { value: k }, b.name)));
    if (drafts.has('brain')) brain.value = drafts.get('brain');
    const box = field('inbox', 'textarea', { rows: 3 });
    const copy = (s) => navigator.clipboard.writeText(s).then(() => alert(t('copied')));
    return [...extraCards, 
      card(t('addInbox'), h('label', {}, t('brain'), brain), box, button(t('send'), () => act('inbox.add', { brain: brain.value, instruction: box.value }, () => drafts.delete('inbox')), 'primary')),
      ...state.inbox.map((m) => {
        const b = state.brains[m.brain];
        const reply = field(`reply-${m.id}`, 'textarea', { rows: 3 });
        const open = ['pending', 'leased', 'waiting_owner'].includes(m.status);
        const verify = async () => { try { checks.set(m.id, await api(`quotes/verify?inbox=${m.id}`)); render(); } catch (e) { alert(e.message); } };
        return card(b.name, pill(m.status), b.trainsOnContent && text(t('trains'), 'text mute'), text(m.instruction),
          m.question && text(m.question), m.reply && h('div', {}, h('h3', {}, t('result')), markdown(m.reply), button(t('checkQuotes'), verify),
            checks.has(m.id) && (checks.get(m.id).length ? assist.quoteList(checks.get(m.id)) : h('p', { class: 'mute' }, t('noQuotesInText')))),
          open && m.brain === 'claude_desktop' && m.status !== 'waiting_owner' && button(t('copyPrompt'), () => copy(t('startSentence'))),
          open && b.state === 'manual_handoff' && h('div', {}, h('div', { class: 'row' }, button(t('copyPackage'), () => copy(m.instruction)), h('a', { href: b.url, target: '_blank', rel: 'noreferrer' }, t('openSite'))),
            h('label', {}, t('paste'), reply), button(t('saveReply'), () => act('inbox.submit', { id: m.id, text: reply.value }, () => drafts.delete(`reply-${m.id}`)))),
          m.status === 'waiting_owner' && h('div', {}, h('label', {}, t('answer'), reply), button(t('sendAnswer'), () => act('inbox.answer', { id: m.id, text: reply.value }, () => drafts.delete(`reply-${m.id}`)))));
      }),
    ];
  },

  office() {
    if (!office) {
      officeLoading ??= import('./office.js')
        .then((m) => m.createOffice({ labels: () => TEXT[lang], onTalk: (id, text) => act('chat.agent', { id, text }), onApprovals: () => { view = 'approvals'; render(); } }))
        .then((o) => { office = o; officeLoading = null; if (view === 'office') render(); })
        .catch((e) => { officeLoading = null; alert(e.message); });
      return [h('p', { class: 'mute' }, t('loading'))];
    }
    return [h('div', { class: 'row' }, h('span', { class: 'mute' }, t('talkTo')), state.agents.filter((x) => x.role === 'worker' && x.enabled).map((x) => button(x.name, () => { drafts.set('prompt', `@${x.name} `); drafts.set('mode', 'quick'); view = 'home'; render(); }, 'chip'))),
      office.root,
      card(t('officeLooks'), h('p', { class: 'mute' }, t('officeLooksNote')), state.agents.filter((x) => x.enabled).map((x) => {
        const own = state.settings.office[x.id] ?? {};
        const pick = (value, options, send) => { const el = h('select', { class: 'narrow', 'aria-label': x.name, onchange: (e) => send(e.target.value) }, options.map(([v, l]) => h('option', { value: v }, l))); el.value = String(value); return el; };
        return h('div', { class: 'row' }, h('strong', {}, x.name),
          pick(own.face ?? '', [['', t('faceAuto')], ...[0, 1, 2, 3, 4, 5].map((n) => [n, `${t('face')} ${n + 1}`])], (v) => v !== '' && act('office.look', { id: x.id, face: v })),
          h('input', { type: 'color', value: own.robe ?? '#26304e', 'aria-label': `${t('robe')} ${x.name}`, onchange: (e) => act('office.look', { id: x.id, robe: e.target.value }) }),
          x.role === 'worker' && pick(own.desk ?? 0, [[0, t('deskAuto')], ...[1, 2, 3, 4].map((n) => [n, `${t('desk')} ${n}`])], (v) => act('office.look', { id: x.id, desk: v })),
          button(t('lookReset'), () => act('office.look', { id: x.id, reset: true })));
      })),
      card(t('liveSteps'), state.steps.slice(-8).reverse().map((s) => h('details', { open: s.status === 'running' }, h('summary', {}, `#${s.task_id} · ${state.agents.find((x) => x.id === s.agent_id)?.name ?? s.agent_id} · ${t(s.status)}`), h('div', { class: 'text' }, String(s.output ?? '').slice(0, 800))))),
      h('div', { class: 'row' }, button(t('closeOffice'), () => { office.dispose(); office = null; view = 'home'; render(); }))];
  },

  chess() {
    return createChessViews({ t, drafts, field, button, card, api, render })();
  },

  machine() { return automation().machine(); },
  accounts() { return automation().accounts(); },
  chrome() { return automation().chrome(); },

  goals() {
    return createGoalViews({ t, state, drafts, field, button, card, act })();
  },

  phone() {
    const level = h('select', { onchange: (e) => act('phone.level', { level: e.target.value }) },
      [0, 1, 2].map((n) => h('option', { value: n, selected: state.phone.level === n }, t(`level${n}`))));
    const pair = async (newKey) => { try { pairing = (await api('phone.enable', { newKey })).pairing; await refresh(); } catch (e) { alert(e.message); } };
    return [card(t('phone'),
      h('p', {}, state.phone.on ? `${t('phoneOn')} (${state.phone.port})` : t('phoneOff')),
      h('p', { class: 'mute' }, t('firewall')),
      h('label', {}, t('phoneLevel'), level),
      h('div', { class: 'row' }, button(t('showQr'), () => pair(false), 'primary'), button(t('newKey'), () => pair(true)),
        state.phone.on && button(t('unpair'), () => act('phone.disable', {}, () => { pairing = null; }), 'danger'),
        pairing && button(t('hideQr'), () => { pairing = null; render(); })),
      pairing && qrImage(pairing),
      h('h3', {}, t('relayTitle')), h('p', { class: 'mute' }, t('relayNote')),
      h('div', { class: 'row' }, field('relay-url', 'input', { dir: 'ltr', placeholder: state.phone.relayUrl || 'https://' }),
        button(t('relaySave'), () => act('phone.relay', { url: drafts.get('relay-url') }, () => { pairing = null; }))),
      state.phone.relayUrl && h('p', {}, `${state.phone.relayOnline ? t('relayOn') : t('relayOff')} `, h('bdi', {}, state.phone.relayUrl)))];
  },

  links() {
    const bot = field('bot-token', 'input', { type: 'password', autocomplete: 'off' });
    const hook = field('hook', 'input', { dir: 'ltr', placeholder: 'http://127.0.0.1:5678/webhook/...' });
    if (!drafts.has('hook')) hook.value = state.webhook;
    return [
      card('Telegram', h('p', { class: 'mute' }, t('tgNote')),
        h('p', {}, !state.telegram.on ? t('tgOff') : state.telegram.paired ? t('tgPaired') : `${t('tgPair')} /pair ${state.telegram.code}`),
        h('label', {}, t('tgToken'), bot),
        h('div', { class: 'row' }, button(t('tgConnect'), () => act('telegram.connect', { token: bot.value }, () => { drafts.delete('bot-token'); }), 'primary'),
          state.telegram.on && button(t('tgDisconnect'), () => act('telegram.disconnect', {}), 'danger'))),
      card('n8n / Webhook', h('p', { class: 'mute' }, t('hookNote')), hook, button(t('save'), () => act('webhook.save', { url: hook.value }, () => drafts.delete('hook')))),
    ];
  },

  toolkit() {
    const k = createToolkitViews({ t, state, drafts, render: () => render(), field, button, card, act, api, go: (v) => { view = v; render(); } });
    return [...k.prompts(), k.skills(), k.connectors()];
  },

  whiteboard() {
    return createBoardViews({ t, state, drafts, render: () => render(), field, button, card, act })();
  },

  studio() {
    return createStudioViews({ t, state, drafts, render: () => render(), field, button, card, act, api, token })();
  },

  folders() {
    return createFolderViews({ t, state, drafts, render: () => render(), field, button, card, act, api, go: (v) => { view = v; render(); } })();
  },

  lists() {
    return createRecordViews({ t, state, drafts, render: () => render(), field, button, card, act, token })();
  },

  usage() {
    return state.usage.length > 1 && card(t('usageTitle'), chart(state.usage.map((u) => [u.day.slice(5), u.total]), 'bar'), h('p', { class: 'mute' }, `${t('failedUnit')}: ${state.usage.reduce((n, u) => n + u.failed, 0)}`));
  },

  quota() {
    const meter = (label, value, note) => h('div', { class: 'row' }, h('span', {}, label), h('meter', { min: 0, max: 1, low: 0.25, high: 0.75, value }), h('span', { class: 'mute' }, note));
    const win = (w) => (w === 'weekly' || w === 'seven_day' ? t('weekly') : t('five'));
    return [views.usage(), 
      card(t('agyQuota'), quota?.length ? quota.map((b) => meter(win(b.window), b.remaining, `${t('left')} ${Math.round(b.remaining * 100)}% — ${t('resets')} ${when(b.resetsAt)}`)) : h('p', { class: 'mute' }, t('unknown'))),
      card(t('claudeQuota'), state.claudeQuota ? Object.entries(state.claudeQuota).map(([k, w]) => meter(win(k), w.utilization, `${t('used')} ${Math.round(w.utilization * 100)}% — ${t('resets')} ${when(w.resetsAt * 1000)}`)) : h('p', { class: 'mute' }, t('unknown'))),
      card(t('freeRam'), h('p', {}, `${state.memory.freeGb} / ${state.memory.totalGb} GB`)),
    ];
  },

  settings() {
    const pass = field('bk-pass', 'input', { type: 'password', autocomplete: 'new-password', placeholder: t('passwordHint') });
    const restore = h('input', { type: 'file', accept: '.wkbk', class: 'hidden', onchange: async (e) => {
      const res = await fetch('/api/restore', { method: 'POST', headers: { 'x-ui-token': token, 'x-backup-password': encodeURIComponent(pass.value) }, body: e.target.files[0] });
      alert(res.ok ? t('restoreReady') : (await res.json()).error);
    } });
    const backup = async () => {
      const res = await fetch('/api/backup', { method: 'POST', headers: { 'x-ui-token': token }, body: JSON.stringify({ password: pass.value }) });
      if (!res.ok) return alert((await res.json()).error);
      h('a', { href: URL.createObjectURL(await res.blob()), download: `wokala-${new Date().toISOString().slice(0, 10)}.wkbk` }).click();
    };
    const choose = (key, options) => h('select', { class: 'narrow', onchange: (e) => { localStorage.setItem(key, e.target.value); appearance(); } },
      options.map((v) => h('option', { value: v, selected: (localStorage.getItem(key) ?? options[0]) === v }, t(`${key}_${v}`))));
    return [
      card(t('appearance'), h('div', { class: 'row' }, h('label', {}, t('theme'), choose('theme', ['auto', 'light', 'dark'])), h('label', {}, t('size'), choose('size', ['normal', 'big', 'bigger']))),
        h('p', { class: 'mute' }, t('shortcuts'))),
      state.update.enabled && card(t('updateTitle'), h('p', { class: 'mute' }, `${t('versionNow')} ${state.update.version}`),
        state.update.state === 'current' && h('p', {}, t('upToDate')),
        state.update.state === 'restart' && h('p', {}, t('restartToApply')),
        state.update.state === 'available' && h('p', {}, `${t('newVersion')} ${state.update.next} (${(state.update.size / 1048576).toFixed(1)} MB)`),
        state.update.state === 'downloading' && h('progress', { max: state.update.size || 1, value: state.update.done }),
        h('div', { class: 'row' }, button(t('updateCheck'), () => act('update.check', {})), state.update.state === 'available' && button(t('updateNow'), () => act('update.apply', {}), 'primary'))),
      card(t('auditTitle'), h('p', { class: 'mute' }, t('auditNote')), h('div', { class: 'row' }, button(t('auditGet'), async () => {
        const res = await fetch('/api/audit', { headers: { 'x-ui-token': token } });
        if (!res.ok) return alert((await res.json()).error);
        h('a', { href: URL.createObjectURL(await res.blob()), download: 'سجل-التدقيق.jsonl' }).click();
      }))),
      workshop.board(), workshop.health(), workshop.needs(),
      card('القايمة الجانبية', h('p', { class: 'mute' }, 'شيل العلامة من اللي مش بتستعمله عشان يختفي من القايمة. بيفضل متاح من Ctrl+K.'),
        h('details', { id: 'hide-screens' }, h('summary', {}, 'اختار الشاشات'), h('div', { class: 'row' }, ...HIDEABLE.map((k) => h('label', {}, h('input', { type: 'checkbox', checked: !hiddenScreens().includes(k), onchange: (e) => { const list = new Set(hiddenScreens()); if (e.target.checked) list.delete(k); else list.add(k); localStorage.setItem('hiddenScreens', JSON.stringify([...list])); render(); } }), ' ', t(k)))))),
      state.profiles && card('ملفات التعريف', h('p', { class: 'mute' }, `دلوقتي: ${state.profiles.current || 'الأساسي'}. كل ملف له وكلاؤه ومحادثاته وكتبه وإعداداته، والحزم بتتسطب لكل ملف لوحده. مفاتيح المزودين ورمز الموبايل مشتركين.`),
        h('div', { class: 'row' }, ...['', ...state.profiles.list].map((n) => button(n || 'الأساسي', () => act('profile.choose', { name: n }, () => alert('اقفل البرنامج وافتحه تاني عشان يتغير الملف.')), n === state.profiles.current ? 'primary' : ''))),
        h('div', { class: 'row nowrap' }, field('profile-name', 'input', { placeholder: 'اسم ملف جديد' }), button('اعمل واختار', () => act('profile.choose', { name: drafts.get('profile-name') }, () => { drafts.delete('profile-name'); alert('اقفل البرنامج وافتحه تاني عشان يتغير الملف.'); })))),
      card('جولات النقاش', h('p', { class: 'mute' }, 'في طريقة «نقاش»: كل جولة زيادة بتستهلك من حصتك أكتر.'),
        ((el) => { el.value = String(state.debateRounds); return el; })(h('select', { class: 'narrow', onchange: (e) => act('debate.rounds', { rounds: e.target.value }) }, [2, 3, 4].map((n) => h('option', { value: n }, `${n} جولات`))))),
      card('متابعة فولدر الملاحظات', h('label', {}, h('input', { type: 'checkbox', checked: state.noteWatch, onchange: (e) => act('note.watch', { on: e.target.checked }) }), ' اقرا التعديلات لوحدك كل 10 دقايق')),
      card('تقطير الذاكرة كل يوم', h('p', { class: 'mute' }, 'مرة في اليوم العقل يقرا نشاط الأسبوع ويقترح معلومات للحفظ، وإنت اللي توافق عليها. بيستهلك من حصتك.'),
        h('label', {}, h('input', { type: 'checkbox', checked: state.autoDistill, onchange: (e) => act('memory.auto', { on: e.target.checked }) }), ' شغّله')),
      card(t('chatsTitle'), h('p', { class: 'mute' }, t('chatsNote')), h('input', { type: 'file', accept: '.json', onchange: async (e) => {
        try { const data = JSON.parse(await e.target.files[0].text()); const r = await api('chats.import', { conversations: data }); alert(`${t('chatsDone')} ${r.added}`); await refresh(); } catch (err) { alert(err.message); }
      } })),
      card(t('backupTitle'), h('p', { class: 'mute' }, t('backupNote')), pass,
        h('div', { class: 'row' }, button(t('backupNow'), backup, 'primary'), button(t('restoreNow'), () => restore.click()), restore)),
      card('نسخة تلقائية كل يوم', h('p', { class: 'mute' }, 'بتتحفظ مشفرة في الفولدر ده، وبنفكها للتأكد إنها سليمة، وبنسيب آخر 7. كلمة السر بتتحفظ في Credential Manager. لو نسيتها النسخ مش هتتفتح.'),
        field('ab-dir', 'input', { dir: 'ltr', placeholder: 'D:\\backups' }), field('ab-pass', 'input', { type: 'password', autocomplete: 'new-password', placeholder: t('passwordHint') }),
        h('div', { class: 'row' }, button('شغّلها', () => act('backup.auto', { dir: drafts.get('ab-dir'), password: drafts.get('ab-pass') }, () => drafts.delete('ab-pass')), 'primary'),
          state.autoBackup && button('وقّفها', () => act('backup.auto', {}))),
        state.autoBackup && h('p', { class: state.autoBackup.error ? 'warnline' : 'mute' }, state.autoBackup.error || `آخر نسخة متأكد منها: ${state.autoBackup.at ? when(state.autoBackup.at) : 'لسه'} · ${state.autoBackup.dir}`)),
      card('إيه اللي بيخرج من جهازك', h('p', { class: 'mute' }, 'حسب إعداداتك دلوقتي. ما بنبعتش إحصائيات لأي حد.'),
        h('ul', {},
          h('li', {}, 'نص أمرك وأي ملف تضيفه له: للعقل اللي بيشتغل (Antigravity أو Claude أو مزود حطيت مفتاحه).'),
          h('li', {}, `صفحات كتبك للعقول: ${state.settings.shareBooks ? 'مسموح' : 'مقفول'}.`),
          h('li', {}, `مزودين بمفاتيحك: ${state.providers.length ? state.providers.map((p) => p.name).join('، ') : 'مفيش'}.`),
          h('li', {}, `تليجرام: ${state.telegram.on ? `شغال${state.telegramApprove ? '، وبيوصله تفاصيل الموافقات' : '، ملخصات قصيرة'}` : 'مقفول'}.`),
          h('li', {}, `الوسيط للموبايل من بره البيت: ${state.phone.on && state.phone.relayUrl ? 'شغال، والرسايل مشفرة' : 'مقفول'}.`),
          h('li', {}, `رابط خارجي عند انتهاء المهمة: ${state.webhook || 'مفيش'}.`),
          h('li', {}, `بحث المتابعة في OpenAlex (كلمات البحث بس): ${state.watches.length || 'مفيش'}.`))),
      card('الموافقة من تليجرام', h('p', { class: 'mute' }, 'لو فتحتها، طلبات الموافقة هتوصلك بزرارين. تفاصيل الطلب بتعدي على سيرفرات تليجرام. الصرف مش داخل.'),
        h('label', {}, h('input', { type: 'checkbox', checked: state.telegramApprove, onchange: (e) => act('telegram.approvals', { on: e.target.checked }) }), ' ', 'أزرار موافقة في تليجرام')),
      card(t('settings'),
      h('label', {}, t('dailyLimit'), h('input', { type: 'number', min: 0, max: 500, value: state.settings.dailyLimit, onchange: (e) => act('settings.save', { dailyLimit: e.target.value }) })),
      h('label', {}, t('maxParallel'), h('input', { type: 'number', min: 1, max: 3, value: state.settings.maxParallel, onchange: (e) => act('settings.save', { maxParallel: e.target.value }) })),
      h('label', {}, h('input', { type: 'checkbox', checked: state.settings.allowDangerous, onchange: (e) => act('settings.save', { allowDangerous: e.target.checked }) }), ' ', t('dangerous')),
      h('label', {}, h('input', { type: 'checkbox', 'data-guide': 'claude-cli', checked: state.settings.claudeCli, onchange: (e) => act('settings.save', { claudeCli: e.target.checked }) }), ' ', t('claudeCli')),
      h('p', { class: 'mute' }, t('privacy')),
      h('label', {}, h('input', { type: 'checkbox', checked: state.settings.shareBooks, onchange: (e) => act('settings.save', { shareBooks: e.target.checked }) }), ' ', t('shareBooks')),
      h('label', {}, 'فولدر شغل الوكلاء (فاضي = فولدر مؤقت معزول)', h('input', { type: 'text', dir: 'ltr', id: 'work-dir', value: state.settings.workDir, placeholder: 'D:\\مشروعي', onchange: (e) => act('settings.save', { workDir: e.target.value }) })),
      h('p', { class: 'mute' }, 'الوكلاء هيشتغلوا على ملفات الفولدر ده، واللي يقروه ممكن يتبعت للعقل. التعديل لسه بموافقتك حسب إعداد الموافقات.'),
      button(t('quit'), () => act('app.quit', {}, () => { document.body.replaceChildren(h('p', {}, t('closed'))); events.close(); }), 'danger'))];
  },

  daily() {
    return createDailyViews({ state, drafts, field, button, card, act, render: () => render() })();
  },

  guide() {
    const has = (fn) => state.tasks.some(fn);
    const passed = [
      has((x) => x.engine === 'practice' && x.status === 'done'),
      state.steps.some((s) => s.output?.startsWith('تمرين: وافقت') || s.output?.startsWith('تمرين: رفضت')),
      state.settings.stopTried,
      state.inbox.some((m) => m.brain === 'claude_desktop' && m.status === 'done'),
      has((x) => !x.engine && x.status === 'done'),
    ];
    // النجاح بالترتيب: خطوة مابتتعلمش ناجحة قبل اللي قبلها.
    for (let i = 1; i < passed.length; i++) passed[i] = passed[i] && passed[i - 1];
    const go = [
      () => sendTask(t('g1task'), true).then(() => { view = 'home'; render(); }),
      () => sendTask(t('g2task'), true).then(() => { view = 'approvals'; render(); }),
      () => act('stop', {}),
      () => { view = 'brains'; render(); },
      () => { view = 'home'; render(); },
    ];
    // مفيش خطوة بتتفتح قبل ما اللي قبلها تنجح.
    return [card('الدليل التفاعلي', h('p', { class: 'mute' }, 'البرنامج بيشتغل قدامك لوحده: ينوّر ويشاور ويكتب، على بيانات تجريبية. توقفه أو تسرّعه أو تقفله في أي لحظة (Esc).'),
      h('div', { class: 'row' }, button('▶ ابدأ من الأول', () => playTour(), 'primary')),
      h('div', { class: 'row chips' }, CHAPTERS.map((c) => button(c, () => playTour(c), 'chip')))), connectionGuides({ state, button, card, h, act, open: (v, sel) => { view = v; render(); window.scrollTo(0, 0); spotlight(sel); } }), featureGuide({ t, button, card, go: (v) => { view = v; render(); } }), ...passed.map((ok, i) => card(`${i + 1}. ${t(`g${i + 1}`)}`, h('div', { class: 'row' },
      h('span', { class: `pill ${ok ? 'passed' : ''}` }, ok ? t('passed') : t('waiting')),
      h('button', { type: 'button', disabled: i > 0 && !passed[i - 1], onclick: go[i] }, t('tryIt')))))];
  },
};

function appearance() {
  const theme = localStorage.getItem('theme');
  if (theme && theme !== 'auto') document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme;
  document.documentElement.style.zoom = { big: 1.12, bigger: 1.25 }[localStorage.getItem('size')] ?? 1;
}
appearance();
applyAccent();

let split = null;
const arabicVoice = () => window.speechSynthesis?.getVoices().find((v) => v.lang.startsWith('ar'));
function speak(value) {
  if (speechSynthesis.speaking) speechSynthesis.cancel();
  else {
    const words = new SpeechSynthesisUtterance(String(value).replace(/```[\s\S]*?```/g, ' ').replace(/[#*|`>_]/g, ' ').slice(0, 4000));
    words.voice = arabicVoice(); words.lang = words.voice.lang; words.onend = render;
    speechSynthesis.speak(words);
  }
  setTimeout(render, 150);
}
window.speechSynthesis?.addEventListener('voiceschanged', () => render());

function automation() { return createAutomationViews({ t, state, drafts, field, button, card, act, api, refresh, render }); }

let openNav = null;
let lastNavView = null;
function render() {
  if (!state) return;
  Object.assign(views, more);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  const focused = document.activeElement?.id;
  const caret = document.activeElement?.selectionStart;
  // أربع حاجات يومية ظاهرة دايمًا، والباقي في أقسام بتتفتح واحد واحد.
  const main = ['home', 'chat', 'office', 'approvals'];
  const groups = [
    ['navBooks', 'books', ['books', 'quotes', 'compare', 'research', 'lists']],
    ['navMake', 'files', ['daily', 'files', 'studio', 'folders', 'tools', 'lab', 'voice', 'whiteboard', 'windows']],
    ['navAuto', 'machine', ['goals', 'machine', 'chrome', 'accounts', 'schedules', 'toolkit']],
    ['navTeam', 'team', ['team', 'brains', 'memory', 'packs', 'quota']],
    ['navFun', 'city', ['city', 'chess']],
    ['navSystem', 'settings', ['phone', 'club', 'vault', 'links', 'settings', 'guide']],
  ];
  const current = groups.find(([, , keys]) => keys.includes(view))?.[0];
  if (view !== lastNavView) { lastNavView = view; if (current) openNav = current; }
  const go = (k) => h('button', { type: 'button', class: view === k ? 'on' : undefined, onclick: () => { view = k; render(); window.scrollTo(0, 0); } },
    icon(k), h('span', {}, t(k)), k === 'approvals' && state.approvals.length > 0 && h('em', {}, String(state.approvals.length)));
  const side_ = document.getElementById('side');
  const scroll = side_.scrollTop;
  side_.replaceChildren(h('div', { class: 'brand' }, h('img', { src: '/icon.png', alt: '' }), t('app')),
    ...main.map(go),
    ...groups.map(([name, symbol, keys]) => [name, symbol, keys.filter((k) => !hiddenScreens().includes(k))]).filter(([, , keys]) => keys.length).flatMap(([name, symbol, keys]) => [
      h('button', { type: 'button', class: `group${openNav === name ? ' open' : ''}`, title: t(name), 'aria-expanded': String(openNav === name), onclick: () => { openNav = openNav === name ? null : name; render(); } },
        icon(symbol), h('span', {}, t(name)), h('b', {}, openNav === name ? '▾' : '◂')),
      ...(openNav === name ? [h('div', { class: 'sub' }, ...keys.map(go))] : []),
    ]));
  side_.scrollTop = scroll;
  document.getElementById('top').replaceChildren(
    h('h1', {}, t(view)),
    h('span', { class: 'spacer' }),
    view === 'office' ? '' : button(split ? t('splitOff') : t('splitOn'), () => { split = split ? null : view; if (split) view = view === 'home' ? 'lists' : 'home'; render(); }),
    button(t('help'), () => { view = 'guide'; render(); }),
    button(t('lang'), () => { lang = lang === 'ar' ? 'en' : 'ar'; localStorage.setItem('lang', lang); render(); }),
    state.stopped ? button(t('resume'), () => act('resume', {}), 'primary') : button(t('stop'), () => act('stop', {}), 'danger'));
  document.getElementById('view').dataset.view = view;
  document.getElementById('banner').replaceChildren(...[
    offline && h('div', { class: 'banner' }, t('offline')),
    state.stopped && h('div', { class: 'banner' }, t('stoppedBanner')),
    state.settings.approvalMode === 'auto' && h('div', { class: 'banner' }, t('autoBanner')),
    !state.settings.privacySeen && h('div', { class: 'banner note' }, t('privacy'), button(t('understood'), () => act('settings.save', { privacySeen: true }))),
  ].filter(Boolean));
  const content = () => views[view]().flat().filter(Boolean);
  const side = split && split !== view && split !== 'office' && view !== 'office' ? split : null;
  document.getElementById('view').replaceChildren(...(side
    ? [h('div', { class: 'split' }, h('div', {}, content()), h('div', {}, h('h3', {}, t(side)), views[side]().flat().filter(Boolean)))]
    : content()));
  if (office) { if (view === 'office') { office.start(); office.update(state); } else office.stop(); }
  const el = focused && document.getElementById(focused);
  if (el) { el.focus(); if (typeof caret === 'number' && el.setSelectionRange) el.setSelectionRange(caret, caret); }
}

async function refresh() {
  state = await api('state');
  render();
}

// اختصار الإيقاف من لوحة المفاتيح.
commandPalette({ t, views: () => ['home', 'daily', 'books', 'quotes', 'compare', 'tools', 'research', 'files', 'studio', 'folders', 'lists', 'whiteboard', 'toolkit', 'memory', 'schedules', 'voice', 'office', 'chat', 'lab', 'windows', 'city', 'club', 'vault', 'approvals', 'team', 'brains', 'packs', 'phone', 'links', 'quota', 'settings', 'guide'], go: (v) => { view = v; render(); }, openTool: (id) => { drafts.set('tool-open', id); view = 'tools'; render(); } });
const SHORTCUTS = ['home', 'books', 'quotes', 'compare', 'tools', 'research', 'files', 'memory', 'schedules', 'voice', 'approvals', 'team', 'settings'];
addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.shiftKey && e.code === 'KeyX') { e.preventDefault(); act('stop', {}); }
  else if (e.altKey && e.code === 'Digit0') { e.preventDefault(); view = 'daily'; render(); }
  else if (e.altKey && /^Digit[1-9]$/.test(e.code)) { e.preventDefault(); view = SHORTCUTS[Number(e.code.slice(5)) - 1]; render(); }
  else if (e.ctrlKey && e.code === 'Comma') { e.preventDefault(); view = 'settings'; render(); }
  else if (e.ctrlKey && e.code === 'KeyI') { e.preventDefault(); view = 'home'; render(); document.getElementById('prompt')?.focus(); }
  else if (e.key === 'F1') { e.preventDefault(); alert(['Ctrl+K لوحة الأوامر', 'Ctrl+I أمر جديد', 'Ctrl+Enter ابعت الأمر', 'Ctrl+, الإعدادات', 'Alt+0 أدوات يومية', 'Alt+1 لـ Alt+9 الشاشات الرئيسية', 'Ctrl+Shift+X الإيقاف الطارئ'].join('\n')); }
  else if (e.ctrlKey && e.key === 'Enter' && document.activeElement?.id === 'prompt') { e.preventDefault(); document.querySelector('[data-send]')?.click(); }
});

await refresh();
// أول مرة بس: الدليل بيبدأ لوحده.
if (!state.settings.tourPlayed && !navigator.webdriver) playTour();
// رابط جديد (بتوكن جديد) في نفس التبويب لازم يعيد التحميل.
addEventListener('hashchange', () => location.reload());
const events = new EventSource(`/api/events?t=${token}`);
events.onmessage = () => refresh();
events.onopen = () => { if (offline) { offline = false; refresh(); } };
// لو البرنامج اتقفل، الشاشة ماتفضلش تعرض حالة قديمة على إنها حقيقية.
events.onerror = () => { offline = true; render(); };
api('quota').then((q) => { quota = q.agy; render(); }).catch(() => {});
setInterval(() => api('quota').then((q) => { quota = q.agy; }).catch(() => {}), 120_000);
