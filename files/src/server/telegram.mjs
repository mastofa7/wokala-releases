// بوت تليجرام خاص بالمالك: يتابع، ويوقف، ويبعت أوامر. أزرار الموافقة مقفولة إلا لو المالك فتحها.
// رسايل تليجرام بتعدي على سيرفراتهم، عشان كده بنبعت ملخصات قصيرة ومفلترة بس.
import { randomInt } from 'node:crypto';
import { redact } from '../core/secrets.mjs';

export function createTelegram({ store, ops, fetchFn = fetch }) {
  let token = null; let abort = null; let code = null;

  const api = async (method, body, signal) => {
    const res = await fetchFn(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
    const data = await res.json();
    if (!data.ok) throw new Error(data.description ?? 'خطأ من تليجرام');
    return data.result;
  };
  const say = (chat, text) => api('sendMessage', { chat_id: chat, text: redact(text).slice(0, 3500) });

  async function handle(message) {
    const chat = message?.chat?.id;
    const text = String(message?.text ?? '').trim();
    if (!chat || message.chat.type !== 'private' || !text) return;
    const owner = store.setting('telegramChat', null);
    if (owner === null) {
      // الربط: المالك يبعت الرمز اللي ظاهر في البرنامج على جهازه.
      if (code && text === `/pair ${code}`) {
        code = null;
        store.setSetting('telegramChat', chat);
        store.audit('telegram_paired');
        await say(chat, 'اتربط. الأوامر: /tasks للمهام، /stop للإيقاف، /run وبعدها الأمر.');
      }
      return;
    }
    if (chat !== owner) return; // أي حد تاني بيتجاهل
    store.audit('telegram', { command: text.split(' ')[0].slice(0, 20) });
    try {
      if (text === '/stop') { ops.stop(); return void await say(chat, 'اتوقف كل حاجة.'); }
      if (text === '/tasks') return void await say(chat, ops.tasks().map((t) => `#${t.id} [${t.status}] ${t.prompt.slice(0, 80)}`).join('\n') || 'مفيش مهام.');
      // كلام عادي من غير أمر: محادثة مستمرة مع التطبيق.
      if (!text.startsWith('/') && ops.say) { ops.say(text); return void await say(chat, 'وصلت، هرد عليك.'); }
      if (text.startsWith('/run ')) return void await say(chat, `اتسجلت المهمة رقم ${ops.submit(text.slice(5))}. الموافقات من الكمبيوتر أو التطبيق.`);
      await say(chat, 'الأوامر: /tasks و /stop و /run وبعدها الأمر.');
    } catch (e) {
      await say(chat, e.message);
    }
  }

  async function press(query) {
    const chat = query?.message?.chat?.id;
    const m = /^ap:(\d+):(once|reject)$/.exec(String(query?.data ?? ''));
    if (!m || chat !== store.setting('telegramChat', null)) return;
    const ok = ops.decide?.(Number(m[1]), m[2]) === true;
    await api('answerCallbackQuery', { callback_query_id: query.id, text: ok ? (m[2] === 'once' ? 'اتوافق' : 'اترفض') : 'الطلب ده مش متاح من هنا' });
  }

  async function poll(signal) {
    let offset = 0;
    while (!signal.aborted) {
      try {
        const updates = await api('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] }, signal);
        for (const u of updates) { offset = u.update_id + 1; if (u.callback_query) await press(u.callback_query); else await handle(u.message); }
      } catch {
        if (signal.aborted) return;
        await new Promise((r) => setTimeout(r, 10_000).unref());
      }
    }
  }

  return {
    handle, press,
    ask(a) {
      const chat = store.setting('telegramChat', null);
      if (!abort || chat === null) return;
      api('sendMessage', { chat_id: chat, text: redact(`محتاج موافقتك: ${a.title}\n${a.detail}`).slice(0, 3500),
        reply_markup: { inline_keyboard: [[{ text: 'وافق مرة', callback_data: `ap:${a.id}:once` }, { text: 'ارفض', callback_data: `ap:${a.id}:reject` }]] } }).catch(() => {});
    },
    get running() { return Boolean(abort); },
    get pairCode() { return code; },
    start(botToken, { listen = true } = {}) {
      this.stop();
      token = botToken;
      if (store.setting('telegramChat', null) === null) code = String(randomInt(100_000, 1_000_000));
      abort = new AbortController();
      if (listen) poll(abort.signal);
      return code;
    },
    notify(text) {
      const chat = store.setting('telegramChat', null);
      if (abort && chat !== null) say(chat, text).catch(() => {});
    },
    stop() { abort?.abort(); abort = null; token = null; code = null; },
  };
}
