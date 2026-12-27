// عالم المكتب اللحظي: لاعبين على شبكتك، بيمشوا، ولما اتنين يقربوا تتفتح لهم غرفة فيديو واحدة. البوابات بتوديك لمكاتب أصحابك.
import { randomBytes, createHash } from 'node:crypto';

export const SIZE = { w: 800, h: 500 };
const NEAR = 60;
const IDLE = 15_000;
const num = (v, max, fallback) => (Number.isFinite(Number(v)) ? Math.min(Math.max(Math.round(Number(v)), 0), max) : fallback);

export function createWorld({ portals = () => [], agents = () => [], clock = Date.now } = {}) {
  const players = new Map();
  const secret = randomBytes(8).toString('hex');
  // غرفة الاتنين ثابتة ومش متخمنة.
  const room = (a, b) => `wokala-${createHash('sha256').update(secret + [a, b].sort().join('|')).digest('hex').slice(0, 16)}`;
  const sweep = () => { for (const [id, p] of players) if (clock() - p.at > IDLE) players.delete(id); };

  return {
    join(name) {
      sweep();
      if (players.size >= 20) throw new Error('المكتب مليان.');
      const id = randomBytes(8).toString('hex');
      players.set(id, { name: String(name ?? '').trim().slice(0, 30) || 'ضيف', x: 400 + (players.size % 5) * 70, y: 420, at: clock() });
      return id;
    },
    move(id, x, y) {
      sweep();
      const me = players.get(String(id));
      if (!me) throw new Error('ادخل المكتب تاني.');
      me.x = num(x, SIZE.w, me.x); me.y = num(y, SIZE.h, me.y); me.at = clock();
      const others = [...players].filter(([other]) => other !== id);
      const near = others.find(([, p]) => Math.hypot(p.x - me.x, p.y - me.y) <= NEAR);
      return {
        me: { x: me.x, y: me.y },
        players: others.map(([, p]) => ({ name: p.name, x: p.x, y: p.y })),
        near: near ? { name: near[1].name, room: room(id, near[0]) } : null,
        agents: agents(), portals: portals(),
      };
    },
    leave(id) { players.delete(String(id)); },
    count() { sweep(); return players.size; },
  };
}
