// صفحة الباب: محادثتك (برمز)، أو الاستقبال للزوار (?desk).
const $ = (id) => document.getElementById(id);
const desk = new URLSearchParams(location.search).has('desk');
const visit = new URLSearchParams(location.search).has('visit');
let enter = null;
const add = (role, text) => {
  const el = document.createElement('div');
  el.className = `msg ${role}`; el.textContent = text;
  $('log').append(el); el.scrollIntoView();
};
const api = async (path, body) => {
  const res = await fetch(path, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${$('code').value}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
};
const speak = (text) => {
  const voice = speechSynthesis.getVoices().find((v) => v.lang.startsWith('ar'));
  if (!voice) return;
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.onstart = () => $('face').classList.add('talking');
  u.onend = () => $('face').classList.remove('talking');
  speechSynthesis.speak(u);
};

let shown = 0;
async function load() {
  if (desk || visit || !$('code').value) return;
  try {
    const { items } = await api('/api/chat');
    for (const m of items.filter((x) => x.id > shown)) { add(m.role === 'me' ? 'me' : 'bot', m.text); shown = m.id; }
  } catch { /* رمز لسه مش مكتمل */ }
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('text').value.trim();
  if (!text) return;
  try {
    if (visit) { await enter(text); $('form').hidden = true; } else if (desk) {
      add('me', text); $('text').value = '';
      const { answer } = await api('/api/reception', { question: text });
      add('bot', answer); speak(answer);
    } else { await api('/api/chat', { text }); $('text').value = ''; await load(); }
  } catch (err) { add('bot', err.message); }
});

if (desk) {
  $('code').hidden = true; $('face').removeAttribute('hidden');
  api('/api/reception').then((d) => { $('name').textContent = d.name; if (d.hello) add('bot', d.hello); }).catch((e) => add('bot', e.message));
} else if (visit) {
  $('code').placeholder = 'رمز الزيارة';
  import('./world.js').then((m) => { enter = m.startVisit(api); });
} else {
  $('code').value = sessionStorage.getItem('door') ?? '';
  $('code').addEventListener('change', () => { sessionStorage.setItem('door', $('code').value); load(); });
  load(); setInterval(load, 3000);
}
