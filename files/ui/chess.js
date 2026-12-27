// الشطرنج: لعب ضد المحرك، وتحليل مباراة بكلام بسيط.
import { h } from './dom.js';

const GLYPH = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const game = { fen: START, legal: null, said: [], from: '', over: null, check: false, busy: false, report: null };

export function createChessViews({ t, drafts, field, button, card, api, render }) {
  const call = async (name, body, then) => {
    if (game.busy) return;
    game.busy = true; render();
    try { then(await api(name, body)); } catch (e) { alert(e.message); }
    finally { game.busy = false; render(); }
  };
  const update = (out) => { Object.assign(game, { fen: out.fen, legal: out.legal, over: out.over, check: out.check, from: '' }); game.said.push(...out.said); };
  const fresh = () => { game.said = []; call('chess.play', {}, update); };

  const click = (sq) => {
    const moves = (game.legal ?? []).filter((m) => m.startsWith(game.from + sq));
    if (game.from && moves.length) {
      // الترقية بتبقى وزير تلقائي.
      const move = moves.find((m) => m.endsWith('q')) ?? moves[0];
      call('chess.play', { fen: game.fen, move, ms: Number(drafts.get('chess-ms') ?? 1500) }, update);
    } else { game.from = (game.legal ?? []).some((m) => m.startsWith(sq)) ? sq : ''; render(); }
  };

  const board = () => {
    const cells = game.fen.split(' ')[0].replaceAll('/', '').replace(/\d/g, (n) => ' '.repeat(Number(n)));
    return h('div', { class: 'chess-board', dir: 'ltr' }, [...cells].map((piece, i) => {
      const sq = 'abcdefgh'[i % 8] + (8 - Math.floor(i / 8));
      const target = game.from && (game.legal ?? []).some((m) => m.startsWith(game.from + sq));
      return h('button', {
        type: 'button', 'aria-label': `${sq} ${piece.trim()}`, onclick: () => click(sq),
        class: `sq ${(i + Math.floor(i / 8)) % 2 ? 'dark' : ''} ${game.from === sq ? 'picked' : ''} ${target ? 'target' : ''} ${piece === piece.toLowerCase() ? 'black' : 'white'}`,
      }, piece.trim() ? GLYPH[piece.toLowerCase()] : '');
    }));
  };

  const strength = () => {
    const el = h('select', { class: 'narrow', onchange: (e) => drafts.set('chess-ms', e.target.value) },
      [[200, 'chessEasy'], [1500, 'chessMid'], [6000, 'chessHard']].map(([v, l]) => h('option', { value: v }, t(l))));
    el.value = drafts.get('chess-ms') ?? '1500';
    return el;
  };

  const report = () => game.report && [
    ...game.report.plan.map((p) => h('p', {}, `${t(p.white ? 'chessWhite' : 'chessBlack')}: ${t('chessMistakes')} ${p.mistakes}. ${p.mistakes ? `${t('chessWeak')} ${p.weakest}.` : ''} ${p.hanging ? t('chessHanging') : ''}`)),
    ...game.report.moves.filter((m) => m.grade).map((m) => h('p', { class: 'mute' }, `${m.n}${m.white ? '.' : '...'} `, h('bdi', {}, m.san), ` ${m.grade}: ${m.why} ${t('chessBetter')} `, h('bdi', {}, m.best))),
  ];

  return () => {
    if (!game.legal && !game.busy) queueMicrotask(fresh);
    return [
      card(t('chess'), h('p', { class: 'mute' }, t('chessNote')),
        h('div', { class: 'row' }, strength(), button(t('chessNew'), fresh)),
        board(),
        h('p', {}, game.busy ? t('chessThinking') : game.over ? `${t('chessOver')} ${game.over}` : game.check ? t('chessCheck') : ''),
        h('p', { class: 'mute', dir: 'ltr' }, game.said.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' '))),
      card(t('chessAnalyse'),
        field('chess-pgn', 'textarea', { rows: 5, dir: 'ltr', placeholder: '1. e4 e5 2. Nf3 ...' }),
        h('div', { class: 'row' },
          button(t('chessAnalyseRun'), () => call('chess.analyze', { pgn: drafts.get('chess-pgn') }, (r) => { game.report = r; }), 'primary'),
          button(t('chessUseMine'), () => { drafts.set('chess-pgn', game.said.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ')); render(); })),
        report()),
    ];
  };
}
