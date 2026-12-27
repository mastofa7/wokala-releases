// أدوات بناء الشاشة. كل نص بيتحط بـ textContent، مفيش innerHTML.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    // «list» خاصية للقراءة بس، لازم تتحط كسمة.
    else if (k !== 'list' && k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

// أيقونات خطية بسيطة (مسارات من رسمنا).
const PATHS = {
  windows: 'M3 4h18v14H3zM7 8h6v5H7zM12 11h5v4h-5zM9 21h6',
  chat: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  club: 'M3 21h18M5 21V8l7-5 7 5v13M10 21v-5h4v5',
  city: 'M3 21h18M5 21V9h6v12M13 21V4h6v17M7 12h2M15 8h2M15 12h2',
  vault: 'M5 5h14v14H5zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 9v3',
  lab: 'M9 3h6M10 3v6l-5 10h14l-5-10V3M8 15h8',
  machine: 'M3 5h18v11H3zM8 20h8M12 16v4M7 9l3 2-3 2M12 13h4',
  chrome: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  accounts: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-5 4-7 8-7s8 2 8 7',
  chess: 'M9 21h6M8 18h8l-1-6 2-3-3-3V3h-4v3L7 9l2 3z',
  home: 'M4 11 12 4l8 7M6 10v10h12V10', books: 'M5 4h4v16H5zM11 4h4v16h-4zM17 5l3 .8-3 14-3-.8',
  quotes: 'M6 7h5v6c0 3-2 4-4 4M14 7h5v6c0 3-2 4-4 4', office: 'M3 21V7l9-4 9 4v14M9 21v-6h6v6',
  voice: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4', packs: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  tools: 'M14 6a4 4 0 0 0-5 5l-6 6 4 4 6-6a4 4 0 0 0 5-5l-3 3-3-1-1-3z',
  research: 'M10 4a6 6 0 1 0 0 12a6 6 0 0 0 0-12zM15 15l5 5',
  files: 'M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6',
  compare: 'M4 5h6v14H4zM14 5h6v14h-6zM6 9h2M16 9h2M6 13h2M16 13h2',
  memory: 'M6 4h12v16l-6-4-6 4z', schedules: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  approvals: 'M5 12l5 5 9-10', team: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-4 3-6 6-6s6 2 6 6M16 11a3 3 0 1 0 0-6M17 14c3 0 5 2 5 6',
  brains: 'M12 3v3M5 9h14v10H5zM9 13h.01M15 13h.01M9 16h6', phone: 'M8 3h8v18H8zM11 18h2',
  links: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  quota: 'M4 19a8 8 0 1 1 16 0M12 19l4-6', settings: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
  guide: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01',
};
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', PATHS[name] ?? '');
  svg.append(path);
  return svg;
}
