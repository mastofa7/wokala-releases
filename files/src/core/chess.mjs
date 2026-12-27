// شطرنج من كتابتنا: قواعد كاملة، وبحث alpha-beta بوقت محدد، وتحليل مباراة.
// اللوحة 64 خانة، الفهرس 0 = a8. الأبيض حروف كبيرة.
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FILES = 'abcdefgh';
export const square = (i) => FILES[i % 8] + (8 - Math.floor(i / 8));
const index = (s) => (8 - Number(s[1])) * 8 + FILES.indexOf(s[0]);
const white = (p) => p !== '' && p === p.toUpperCase();

export function parseFen(fen) {
  const [rows, turn, castle = '-', ep = '-', half = '0', full = '1'] = String(fen).trim().split(/\s+/);
  const board = [];
  for (const c of rows.replaceAll('/', '')) {
    if (/[1-8]/.test(c)) board.push(...Array(Number(c)).fill(''));
    else if (/[pnbrqk]/i.test(c)) board.push(c);
    else throw new Error('وضع اللوحة مش صحيح.');
  }
  if (board.length !== 64 || !'wb'.includes(turn) || !board.includes('K') || !board.includes('k')) throw new Error('وضع اللوحة مش صحيح.');
  return { board, w: turn === 'w', castle: castle === '-' ? '' : castle, ep: ep === '-' ? -1 : index(ep), half: Number(half), full: Number(full) };
}

export function toFen(p) {
  const rows = [];
  for (let r = 0; r < 8; r += 1) rows.push(p.board.slice(r * 8, r * 8 + 8).map((x) => x || '1').join('').replace(/1+/g, (m) => m.length));
  return `${rows.join('/')} ${p.w ? 'w' : 'b'} ${p.castle || '-'} ${p.ep < 0 ? '-' : square(p.ep)} ${p.half} ${p.full}`;
}

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const LINE = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIRS = { n: KNIGHT, b: DIAG, r: LINE, q: [...DIAG, ...LINE], k: [...DIAG, ...LINE] };
const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

// هل الخانة متهددة من لون معين؟
function attacked(b, sq, byWhite) {
  const r = sq >> 3, c = sq & 7;
  const is = (rr, cc, type) => on(rr, cc) && b[rr * 8 + cc] === (byWhite ? type.toUpperCase() : type);
  const pr = byWhite ? r + 1 : r - 1;
  if (is(pr, c - 1, 'p') || is(pr, c + 1, 'p')) return true;
  if (KNIGHT.some(([dr, dc]) => is(r + dr, c + dc, 'n'))) return true;
  if (DIRS.k.some(([dr, dc]) => is(r + dr, c + dc, 'k'))) return true;
  for (const [dirs, types] of [[DIAG, 'bq'], [LINE, 'rq']]) {
    for (const [dr, dc] of dirs) {
      for (let rr = r + dr, cc = c + dc; on(rr, cc); rr += dr, cc += dc) {
        const x = b[rr * 8 + cc];
        if (!x) continue;
        if (white(x) === byWhite && types.includes(x.toLowerCase())) return true;
        break;
      }
    }
  }
  return false;
}
export const inCheck = (p, w = p.w) => attacked(p.board, p.board.indexOf(w ? 'K' : 'k'), !w);

function pseudo(p) {
  const out = [], b = p.board;
  const push = (from, to, extra = {}) => out.push({ from, to, cap: b[to], promo: '', ...extra });
  for (let from = 0; from < 64; from += 1) {
    const piece = b[from];
    if (!piece || white(piece) !== p.w) continue;
    const type = piece.toLowerCase(), r = from >> 3, c = from & 7;
    if (type === 'p') {
      const d = p.w ? -1 : 1;
      const add = (to, extra) => {
        if (to >> 3 === (p.w ? 0 : 7)) for (const promo of 'qrbn') push(from, to, { ...extra, promo });
        else push(from, to, extra);
      };
      if (!b[from + d * 8]) {
        add(from + d * 8);
        if (r === (p.w ? 6 : 1) && !b[from + d * 16]) push(from, from + d * 16, { double: true });
      }
      for (const dc of [-1, 1]) {
        if (!on(r + d, c + dc)) continue;
        const to = (r + d) * 8 + c + dc;
        if (b[to] && white(b[to]) !== p.w) add(to);
        else if (to === p.ep) push(from, to, { enPassant: true, cap: p.w ? 'p' : 'P' });
      }
      continue;
    }
    const slide = 'brq'.includes(type);
    for (const [dr, dc] of DIRS[type]) {
      for (let rr = r + dr, cc = c + dc; on(rr, cc); rr += dr, cc += dc) {
        const to = rr * 8 + cc;
        if (b[to] && white(b[to]) === p.w) break;
        push(from, to);
        if (b[to] || !slide) break;
      }
    }
    if (type === 'k' && from === (p.w ? 60 : 4) && !attacked(b, from, !p.w)) {
      const [ks, qs] = p.w ? ['K', 'Q'] : ['k', 'q'];
      const rook = p.w ? 'R' : 'r';
      if (p.castle.includes(ks) && b[from + 3] === rook && !b[from + 1] && !b[from + 2] && !attacked(b, from + 1, !p.w)) push(from, from + 2, { castle: 'O-O' });
      if (p.castle.includes(qs) && b[from - 4] === rook && !b[from - 1] && !b[from - 2] && !b[from - 3] && !attacked(b, from - 1, !p.w)) push(from, from - 2, { castle: 'O-O-O' });
    }
  }
  return out;
}

const RIGHTS = { 60: 'KQ', 63: 'K', 56: 'Q', 4: 'kq', 7: 'k', 0: 'q' };
export function apply(p, m) {
  const b = p.board.slice();
  const piece = b[m.from];
  b[m.to] = m.promo ? (p.w ? m.promo.toUpperCase() : m.promo) : piece;
  b[m.from] = '';
  if (m.enPassant) b[m.to + (p.w ? 8 : -8)] = '';
  if (m.castle === 'O-O') { b[m.from + 1] = b[m.from + 3]; b[m.from + 3] = ''; }
  if (m.castle === 'O-O-O') { b[m.from - 1] = b[m.from - 4]; b[m.from - 4] = ''; }
  let castle = p.castle;
  for (const sq of [m.from, m.to]) for (const x of RIGHTS[sq] ?? '') castle = castle.replace(x, '');
  return { board: b, w: !p.w, castle, ep: m.double ? (m.from + m.to) / 2 : -1, half: piece.toLowerCase() === 'p' || m.cap ? 0 : p.half + 1, full: p.full + (p.w ? 0 : 1) };
}

export const legal = (p) => pseudo(p).filter((m) => !inCheck(apply(p, m), p.w));
export function perft(p, depth) {
  if (!depth) return 1;
  return legal(p).reduce((n, m) => n + perft(apply(p, m), depth - 1), 0);
}

export function outcome(p) {
  if (!legal(p).length) return inCheck(p) ? (p.w ? '0-1' : '1-0') : '1/2-1/2';
  const rest = p.board.filter((x) => x && x.toLowerCase() !== 'k').join('').toLowerCase();
  if (p.half >= 100 || rest === '' || rest === 'b' || rest === 'n') return '1/2-1/2';
  return null;
}

export function san(p, m, moves = legal(p)) {
  let s = m.castle;
  if (!s) {
    const type = p.board[m.from].toUpperCase();
    if (type === 'P') s = (m.cap ? `${FILES[m.from & 7]}x` : '') + square(m.to) + (m.promo ? `=${m.promo.toUpperCase()}` : '');
    else {
      const twins = moves.filter((x) => x.to === m.to && x.from !== m.from && p.board[x.from] === p.board[m.from]);
      let which = '';
      if (twins.length) {
        if (!twins.some((x) => (x.from & 7) === (m.from & 7))) which = FILES[m.from & 7];
        else if (!twins.some((x) => x.from >> 3 === m.from >> 3)) which = square(m.from)[1];
        else which = square(m.from);
      }
      s = type + which + (m.cap ? 'x' : '') + square(m.to);
    }
  }
  const next = apply(p, m);
  if (inCheck(next)) s += legal(next).length ? '+' : '#';
  return s;
}

const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
// تقييم: المادة + التمركز في الوسط + تقدم العساكر + أمان الملك قبل النهاية.
function evaluate(p) {
  let score = 0, heavy = 0;
  for (const x of p.board) if (x && !'pk'.includes(x.toLowerCase())) heavy += VALUE[x.toLowerCase()];
  const endgame = heavy < 2600;
  for (let i = 0; i < 64; i += 1) {
    const x = p.board[i];
    if (!x) continue;
    const type = x.toLowerCase(), w = white(x), r = i >> 3, c = i & 7;
    const centre = 6 - Math.abs(3.5 - r) - Math.abs(3.5 - c);
    const advance = w ? 6 - r : r - 1;
    let v = VALUE[type];
    if (type === 'n' || type === 'b') v += centre * 8 - ((w ? r === 7 : r === 0) ? 15 : 0);
    else if (type === 'p') v += advance * (endgame ? 14 : 4) + (c > 1 && c < 6 ? advance * 4 : 0);
    else if (type === 'q') v += centre * 2;
    else if (type === 'r') v += (w ? r === 1 : r === 6) ? 20 : 0;
    else if (type === 'k') v += endgame ? centre * 10 : ((w ? r === 7 : r === 0) && (c < 3 || c > 5) ? 30 : -centre * 10);
    score += w ? v : -v;
  }
  return p.w ? score : -score;
}

export const MATE = 100000;
const order = (p, moves) => moves.sort((a, b) => rank(p, b) - rank(p, a));
const rank = (p, m) => (m.cap ? 10 * VALUE[m.cap.toLowerCase()] - VALUE[p.board[m.from].toLowerCase()] / 10 : 0) + (m.promo === 'q' ? 9000 : 0);
const TIMEOUT = Symbol('timeout');

export function search(p, { ms = 1000, maxDepth = 30 } = {}) {
  const until = Date.now() + ms;
  let nodes = 0;
  const tick = () => { if ((nodes += 1) % 512 === 0 && Date.now() > until) throw TIMEOUT; };
  const quiet = (pos, alpha, beta, depth) => {
    tick();
    const stand = evaluate(pos);
    if (stand >= beta || depth <= 0) return stand;
    if (stand > alpha) alpha = stand;
    for (const m of order(pos, pseudo(pos).filter((x) => x.cap || x.promo))) {
      const next = apply(pos, m);
      if (inCheck(next, pos.w)) continue;
      const v = -quiet(next, -beta, -alpha, depth - 1);
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  };
  const negamax = (pos, depth, alpha, beta, ply) => {
    tick();
    if (pos.half >= 100) return 0;
    const check = inCheck(pos);
    if (depth <= 0 && !check) return quiet(pos, alpha, beta, 6);
    let any = false;
    for (const m of order(pos, pseudo(pos))) {
      const next = apply(pos, m);
      if (inCheck(next, pos.w)) continue;
      any = true;
      const v = -negamax(next, ply > 8 ? depth - 1 : depth - 1 + (check ? 1 : 0), -beta, -alpha, ply + 1);
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return any ? alpha : check ? -MATE + ply : 0;
  };
  const roots = order(p, legal(p));
  if (!roots.length) return { move: null, score: inCheck(p) ? -MATE : 0, depth: 0 };
  let best = { move: roots[0], score: evaluate(p), depth: 0 };
  try {
    for (let depth = 1; depth <= maxDepth; depth += 1) {
      let alpha = -Infinity, pick = roots[0];
      for (const m of roots) {
        const v = -negamax(apply(p, m), depth - 1, -Infinity, -alpha, 1);
        if (v > alpha) { alpha = v; pick = m; }
      }
      best = { move: pick, score: alpha, depth };
      roots.splice(roots.indexOf(pick), 1);
      roots.unshift(pick);
      if (Math.abs(alpha) > MATE - 100) break;
    }
  } catch (e) { if (e !== TIMEOUT) throw e; }
  return best;
}

export function findMove(p, text) {
  const moves = legal(p);
  const want = String(text).replace(/[+#!?]/g, '').replace(/^0-0-0$/, 'O-O-O').replace(/^0-0$/, 'O-O');
  return moves.find((m) => square(m.from) + square(m.to) + m.promo === want)
    ?? moves.find((m) => san(p, m, moves).replace(/[+#]/g, '') === want) ?? null;
}

export function parsePgn(pgn) {
  let s = String(pgn).slice(0, 20000).replace(/^\s*\[.*\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;.*$/gm, ' ');
  while (/\([^()]*\)/.test(s)) s = s.replace(/\([^()]*\)/g, ' ');
  return s.replace(/\$\d+/g, ' ').replace(/\d+\.+/g, ' ').split(/\s+/).filter((x) => x && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(x));
}

const PHASE = (ply, p) => (ply < 20 ? 'الافتتاح' : p.board.filter((x) => x && !'pk'.includes(x.toLowerCase())).length <= 6 ? 'النهاية' : 'وسط الدور');
const PIECE = { p: 'عسكري', n: 'حصان', b: 'فيل', r: 'طابية', q: 'وزير' };

// لكل نقلة: كام خسرت مقارنة بأحسن نقلة، وليه بكلام بسيط.
export function analyze(pgn, { ms = 300 } = {}) {
  const words = parsePgn(pgn);
  if (!words.length) throw new Error('الصق نقلات المباراة (PGN).');
  if (words.length > 200) throw new Error('المباراة أطول من 100 نقلة.');
  let p = parseFen(START);
  const history = [];
  for (const [ply, word] of words.entries()) {
    const m = findMove(p, word);
    if (!m) throw new Error(`النقلة رقم ${ply + 1} «${word}» مش قانونية.`);
    history.push({ p, m });
    p = apply(p, m);
  }
  const evals = [...history.map((h) => h.p), p].map((pos) => search(pos, { ms }));
  const moves = history.map(({ p: pos, m }, ply) => {
    const best = evals[ply];
    const played = -evals[ply + 1].score;
    const same = best.move.from === m.from && best.move.to === m.to;
    const loss = same ? 0 : Math.max(0, Math.min(best.score, 2000) - Math.min(played, 2000));
    const grade = loss >= 250 ? 'غلطة كبيرة' : loss >= 120 ? 'غلطة' : loss >= 60 ? 'غير دقيقة' : '';
    let why = '';
    if (grade) {
      const reply = evals[ply + 1].move;
      if (played < -MATE + 100) why = 'بتسمح بكش مات.';
      else if (best.score > MATE - 100) why = 'فوّت كش مات.';
      else if (reply?.cap) why = `الخصم يقدر ياخد ${PIECE[reply.cap.toLowerCase()]} بـ ${san(apply(pos, m), reply)}.`;
      else if (best.move.cap) why = `كان ممكن تاخد ${PIECE[best.move.cap.toLowerCase()]}.`;
      else why = 'في نقلة بتحسّن وضعك أكتر.';
    }
    const score = evals[ply + 1].score * (pos.w ? -1 : 1);
    return { n: Math.floor(ply / 2) + 1, white: pos.w, san: san(pos, m), best: grade ? san(pos, best.move) : '', grade, why, score: Math.round(score) / 100, phase: PHASE(ply, pos) };
  });
  const plan = [true, false].map((w) => {
    const bad = moves.filter((x) => x.white === w && x.grade);
    const by = Object.entries(bad.reduce((a, x) => ({ ...a, [x.phase]: (a[x.phase] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
    return { white: w, mistakes: bad.length, weakest: by[0]?.[0] ?? '', hanging: bad.filter((x) => x.why.startsWith('الخصم')).length };
  });
  return { moves, plan, result: outcome(p) };
}
