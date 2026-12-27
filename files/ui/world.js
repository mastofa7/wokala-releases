// شاشة المكتب اللحظي (?visit): امشي بالأسهم أو بالدوس.
const $ = (id) => document.getElementById(id);

export function startVisit(api) {
  const canvas = document.createElement('canvas');
  canvas.width = 800; canvas.height = 500; canvas.id = 'world';
  const call = document.createElement('a');
  call.id = 'call'; call.hidden = true; call.target = '_blank'; call.rel = 'noreferrer noopener';
  const note = document.createElement('p');
  note.textContent = 'امشي بالأسهم أو دوس على المكان. قرّب من حد تظهر مكالمة الفيديو (Jitsi).';
  $('log').replaceChildren(note, canvas, call);
  $('text').placeholder = 'اكتب اسمك وادخل';

  let id = null; let target = null; let state = null; let busy = false;
  const keys = new Set();
  addEventListener('keydown', (e) => { if (e.key.startsWith('Arrow') && id) { keys.add(e.key); target = null; e.preventDefault(); } });
  addEventListener('keyup', (e) => keys.delete(e.key));
  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    target = { x: ((e.clientX - r.left) * 800) / r.width, y: ((e.clientY - r.top) * 500) / r.height };
  });

  const draw = () => {
    const g = canvas.getContext('2d');
    g.fillStyle = '#1b222c'; g.fillRect(0, 0, 800, 500);
    g.textAlign = 'center'; g.font = '14px sans-serif';
    state.agents.forEach((name, i) => {
      const x = 100 + (i % 5) * 150; const y = 90 + Math.floor(i / 5) * 110;
      g.fillStyle = '#5a4a35'; g.fillRect(x - 45, y, 90, 32);
      g.fillStyle = '#d9b38c'; g.beginPath(); g.arc(x, y - 12, 13, 0, 7); g.fill();
      g.fillStyle = '#cdd6e0'; g.fillText(name, x, y + 50);
    });
    state.portals.forEach((p, i) => {
      g.fillStyle = '#7048c8'; g.beginPath(); g.ellipse(60 + i * 120, 470, 26, 16, 0, 0, 7); g.fill();
      g.fillStyle = '#cdd6e0'; g.fillText(p.name, 60 + i * 120, 448);
    });
    for (const p of [...state.players, { ...state.me, name: 'إنت', mine: true }]) {
      g.fillStyle = p.mine ? '#3b82f6' : '#22a06b'; g.beginPath(); g.arc(p.x, p.y, 16, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.fillText(p.name, p.x, p.y - 22);
    }
  };

  const step = async () => {
    if (!id || busy) return;
    busy = true;
    let { x, y } = state?.me ?? { x: 400, y: 420 };
    if (keys.has('ArrowLeft')) x -= 14;
    if (keys.has('ArrowRight')) x += 14;
    if (keys.has('ArrowUp')) y -= 14;
    if (keys.has('ArrowDown')) y += 14;
    if (target) {
      const d = Math.hypot(target.x - x, target.y - y);
      if (d < 16) { x = target.x; y = target.y; target = null; } else { x += ((target.x - x) / d) * 16; y += ((target.y - y) / d) * 16; }
    }
    try {
      state = await api('/api/world', { id, x, y });
      draw();
      call.hidden = !state.near;
      if (state.near) { call.href = `https://meet.jit.si/${state.near.room}`; call.textContent = `📹 مكالمة مع ${state.near.name}`; }
      // الدخول في بوابة بيوديك لباب صاحبك.
      const hit = state.portals.findIndex((p, i) => Math.hypot(state.me.x - (60 + i * 120), state.me.y - 470) < 24);
      if (hit >= 0) location.href = `${state.portals[hit].url}?visit`;
    } catch (e) { note.textContent = e.message; id = null; }
    busy = false;
  };
  setInterval(step, 200);

  return async (name) => { ({ id } = await api('/api/world', { join: name })); state = null; };
}
