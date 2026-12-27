// الدليل التفاعلي: بيشتغل لوحده فوق الشاشات الحقيقية (ينوّر ويشاور ويكتب ويدوس)، على بيانات تجريبية مؤقتة.
import { h } from './dom.js';
import { SCRIPT } from './tour-script.js';

class Stopped extends Error {}

/** بيتحرك في الواجهة زي ما الإنسان بيعمل. */
class Stage {
  missed = [];
  target = null;
  constructor(flags, pointer) { this.flags = flags; this.pointer = pointer; }

  async pause(ms) {
    let left = ms / this.flags.speed();
    do {
      await new Promise((ok) => setTimeout(ok, 50));
      if (this.flags.stopped) throw new Stopped();
      if (!this.flags.paused) left -= 50;
    } while (left > 0);
  }

  // بندوّر من جديد كل مرة، لأن الشاشة بتترسم تاني مع كل تغيير.
  look(selector, text = '') {
    return [...document.querySelectorAll(selector)].find((el) => el.getClientRects().length && (!text || el.textContent.includes(text))) ?? null;
  }

  async find(selector, text = '') {
    for (let i = 0; i < 60; i++) {
      const el = this.look(selector, text);
      if (el) return el;
      await this.pause(100 * this.flags.speed());
    }
    this.missed.push(`${selector} ${text}`.trim());
    return null;
  }

  async spot(selector, text = '') {
    const el = await this.find(selector, text);
    if (!el) return null;
    if (!el.closest('#side, #top')) el.scrollIntoView({ block: el.offsetHeight > innerHeight * 0.5 ? 'start' : 'center' });
    this.target = () => this.look(selector, text);
    return el;
  }

  async aim(selector, text) {
    const el = await this.spot(selector, text);
    if (!el) return null;
    await this.pause(150);
    const r = el.getBoundingClientRect();
    this.pointer(r.left + r.width / 2, r.top + Math.min(r.height / 2, 60), false);
    await this.pause(450);
    return this.look(selector, text);
  }

  async click(selector, text = '') {
    const el = await this.aim(selector, text);
    if (!el) return;
    const r = el.getBoundingClientRect();
    this.pointer(r.left + r.width / 2, r.top + r.height / 2, true);
    await this.pause(180);
    this.pointer(r.left + r.width / 2, r.top + r.height / 2, false);
    this.target = null;
    this.look(selector, text)?.click();
    await this.pause(500);
  }

  async type(selector, value) {
    if (!await this.aim(selector)) return;
    for (let i = 1; i <= value.length; i++) {
      const el = this.look(selector);
      if (!el) break;
      el.value = value.slice(0, i);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await this.pause(35);
    }
    await this.pause(300);
  }

  async choose(selector, value) {
    const el = await this.aim(selector);
    if (!el) return;
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await this.pause(600);
  }
}

let running = false;
export const tourRunning = () => running;
export const CHAPTERS = [...new Set(SCRIPT.map((s) => s.chapter))];

/**
 * enter() بيحوّل البرنامج للبيانات التجريبية ويرجّع دالة ترجّعه زي ما كان.
 * show(view) بيفتح شاشة، refresh() بيعيد قراءة الحالة.
 */
export async function startTour({ enter, show, refresh, from }) {
  if (running) return;
  running = true;
  const flags = { paused: false, stopped: false, fast: false, speed: () => window.__tourSpeed ?? (flags.fast ? 1.6 : 1) };
  const light = h('div', { class: 'tour-light', hidden: true });
  const dot = h('div', { class: 'tour-pointer' });
  const fill = h('i');
  const head = h('small');
  const say = h('p', { 'aria-live': 'polite' });
  const pauseButton = h('button', { type: 'button', onclick: () => toggle() }, '⏸ وقّف');
  const fastButton = h('button', { type: 'button', onclick: () => { flags.fast = !flags.fast; fastButton.textContent = flags.fast ? 'سرعة عادية' : 'أسرع'; } }, 'أسرع');
  const toggle = () => { flags.paused = !flags.paused; pauseButton.textContent = flags.paused ? '▶ كمّل' : '⏸ وقّف'; };
  const close = () => { flags.stopped = true; };
  const root = h('div', { class: 'tour', role: 'region', 'aria-label': 'الدليل التفاعلي' },
    h('div', { class: 'tour-shield' }), light, dot,
    h('div', { class: 'tour-bar' }, h('div', { class: 'tour-progress' }, fill), h('div', { class: 'tour-text' }, head, say),
      h('div', { class: 'tour-controls' }, pauseButton, fastButton, h('button', { type: 'button', class: 'danger', onclick: close }, '✕ اقفل الدليل'))));

  const stage = new Stage(flags, (x, y, pressed) => { dot.style.left = `${x}px`; dot.style.top = `${y}px`; dot.classList.toggle('pressed', pressed); });
  // النور بيتابع العنصر حتى لو الشاشة اترسمت تاني أو اتحركت.
  const follow = setInterval(() => {
    const el = stage.target?.();
    light.hidden = !el;
    if (!el) return;
    const r = el.getBoundingClientRect();
    Object.assign(light.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` });
  }, 100);
  // مفاتيح المستخدم ماتوصلش للشاشات وهو الدليل بيكتب فيها.
  const keys = (e) => {
    if (!e.isTrusted) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type !== 'keydown') return;
    if (e.key === 'Escape') close();
    if (e.key === ' ') toggle();
  };
  addEventListener('keydown', keys, true);

  let leave = null;
  let poll = 0;
  try {
    leave = await enter();
    document.body.append(root);
    document.body.classList.add('touring');
    dot.style.left = `${innerWidth / 2}px`; dot.style.top = `${innerHeight / 2}px`;
    poll = setInterval(() => refresh().catch(() => {}), 900);
    // البداية من فصل معين بتشغّل اللي قبله لأ، فكل فصل بيجهّز حاجته بنفسه.
    const steps = from ? SCRIPT.slice(SCRIPT.findIndex((s) => s.chapter === from)) : SCRIPT;
    for (const [i, step] of steps.entries()) {
      stage.target = null;
      fill.style.width = `${((i + 1) / steps.length) * 100}%`;
      head.textContent = `الدليل — ${step.chapter} (${i + 1}/${steps.length}) — بيانات تجريبية`;
      say.textContent = step.say;
      const started = Date.now();
      if (step.go) { await show(step.go); scrollTo(0, 0); await stage.pause(600); }
      if (step.spot) await stage.spot(...[step.spot].flat());
      await step.act?.(stage);
      // وقت كفاية لقراءة الجملة، ناقص اللي الحركة خدته.
      await stage.pause(Math.max(900, Math.max(3200, step.say.length * 65) - (Date.now() - started) * flags.speed()));
    }
  } catch (e) {
    if (!(e instanceof Stopped)) throw e;
  } finally {
    flags.stopped = true;
    clearInterval(follow); clearInterval(poll);
    removeEventListener('keydown', keys, true);
    root.remove();
    document.body.classList.remove('touring');
    window.__tourMissed = stage.missed;
    running = false;
    await leave?.();
  }
}
