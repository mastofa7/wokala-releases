// البحث في خيط منفصل عشان البرنامج مايقفش وهو بيفكر.
import { parentPort, workerData } from 'node:worker_threads';
import { START, analyze, apply, findMove, inCheck, legal, outcome, parseFen, san, search, square, toFen } from './chess.mjs';

const view = (p, extra = {}) => ({ fen: toFen(p), legal: outcome(p) ? [] : legal(p).map((m) => square(m.from) + square(m.to) + m.promo), over: outcome(p), check: inCheck(p), ...extra });

function play({ fen = START, move, ms = 1500 }) {
  let p = parseFen(fen);
  const said = [];
  if (move) {
    const m = findMove(p, move);
    if (!m) throw new Error('النقلة مش قانونية.');
    said.push(san(p, m));
    p = apply(p, m);
    if (!outcome(p)) {
      const reply = search(p, { ms: Math.min(Number(ms) || 1500, 8000) }).move;
      said.push(san(p, reply));
      p = apply(p, reply);
    }
  }
  return view(p, { said });
}

try { parentPort.postMessage({ ok: workerData.kind === 'analyze' ? analyze(workerData.pgn) : play(workerData) }); }
catch (e) { parentPort.postMessage({ error: e.message }); }
