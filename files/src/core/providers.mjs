// المزودين: أي نقطة متوافقة مع واجهة OpenAI (محلية زي Ollama، أو سحابية بمفتاحك)، وسجل لكل طلب.
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { now } from './db.mjs';
import { redact } from './secrets.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS providers (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, base_url TEXT NOT NULL, model TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0,
  price_in REAL NOT NULL DEFAULT 0, price_out REAL NOT NULL DEFAULT 0, effort TEXT, enabled INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS calls (
  id INTEGER PRIMARY KEY, task_id INTEGER, agent_id TEXT, engine TEXT NOT NULL, model TEXT, in_tokens INTEGER, out_tokens INTEGER,
  cost REAL NOT NULL DEFAULT 0, ms INTEGER, ok INTEGER NOT NULL, error TEXT, created_at TEXT NOT NULL);
`;
const EFFORTS = ['', 'low', 'medium', 'high'];
// عناوين مزودين معروفين. اسم النموذج بتجيبه بزر «هات النماذج» بعد المفتاح. بعضهم بيطلب توثيق بالتليفون.
export const PROVIDER_PRESETS = [
  ['OpenRouter', 'https://openrouter.ai/api/v1'], ['Groq', 'https://api.groq.com/openai/v1'], ['Google Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai'],
  ['Mistral', 'https://api.mistral.ai/v1'], ['Cerebras', 'https://api.cerebras.ai/v1'], ['Together', 'https://api.together.xyz/v1'], ['DeepSeek', 'https://api.deepseek.com/v1'],
  ['OpenAI', 'https://api.openai.com/v1'], ['Hugging Face', 'https://router.huggingface.co/v1'], ['NVIDIA', 'https://integrate.api.nvidia.com/v1'],
];
const isLocal = (url) => ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname);

// «عقل بأمر»: أداة سطر أوامر متسطبة عندك (أو على سيرفر بعيد بـ ssh)، الطلب بيتبعت لها على الدخل.
function runTool(provider, { prompt, signal }) {
  const [cmd, ...args] = JSON.parse(provider.base_url.slice(4));
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true, signal: AbortSignal.any([signal, AbortSignal.timeout(600_000)].filter(Boolean)) });
    let out = ''; let err = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { out = (out + d).slice(-100_000); });
    child.stderr.setEncoding('utf8').on('data', (d) => { err = (err + d).slice(-500); });
    child.on('error', (e) => reject(new Error(e.code === 'ENOENT' ? `البرنامج «${cmd}» مش متسطب.` : 'الأداة اتوقفت.')));
    child.on('close', (code) => (code === 0 && out.trim() ? resolve({ text: out.trim(), usage: { in: null, out: null }, model: cmd }) : reject(new Error(`«${provider.name}» وقف برمز ${code}: ${redact(err)}`))));
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
  });
}

export function createProviders(store, { keys = null, fetchFn = fetch, changed = () => {} } = {}) {
  store.exec(SCHEMA);
  store.exec('CREATE TABLE IF NOT EXISTS resp_cache (key TEXT PRIMARY KEY, out TEXT NOT NULL, at INTEGER NOT NULL)');
  const keyOf = (s) => createHash('sha256').update(s).digest('hex');
  const cache = {
    get(k) { const r = store.get('SELECT out,at FROM resp_cache WHERE key=?', keyOf(k)); return r && { at: r.at, out: JSON.parse(r.out) }; },
    set(k, v) {
      store.run('INSERT OR REPLACE INTO resp_cache(key,out,at) VALUES(?,?,?)', keyOf(k), JSON.stringify(v.out), v.at);
      store.run('DELETE FROM resp_cache WHERE at<?', Date.now() - 86_400_000);
    },
  };
  const get = (id) => store.get('SELECT * FROM providers WHERE id=?', String(id));

  function save(b) {
    const name = String(b.name ?? '').trim().slice(0, 40);
    const model = String(b.model ?? '').trim().slice(0, 100);
    let url;
    try { url = new URL(String(b.baseUrl ?? '').trim()); } catch { throw new Error('العنوان مش صحيح.'); }
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocal(url.href))) throw new Error('العنوان لازم https، أو على جهازك (127.0.0.1).');
    if (url.username || url.password || url.search) throw new Error('العنوان من غير كلمة سر أو معاملات. المفتاح في خانته.');
    if (!name || !model) throw new Error('الاسم واسم النموذج مطلوبين.');
    const id = String(b.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `p${Date.now()}`).slice(0, 30);
    if (!/^[a-z0-9-]+$/.test(id)) throw new Error('المعرّف حروف إنجليزي وأرقام بس.');
    const paid = b.paid === true ? 1 : 0;
    const price = (v) => Math.max(Number(v) || 0, 0);
    if (paid && !price(b.priceIn) && !price(b.priceOut)) throw new Error('المزود المدفوع لازم سعره عشان نحسب المصروف.');
    store.run(`INSERT INTO providers(id,name,base_url,model,paid,price_in,price_out,effort,enabled) VALUES(?,?,?,?,?,?,?,?,1)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name, base_url=excluded.base_url, model=excluded.model, paid=excluded.paid, price_in=excluded.price_in, price_out=excluded.price_out, effort=excluded.effort, enabled=1`,
      id, name, url.href.replace(/\/$/, ''), model, paid, price(b.priceIn), price(b.priceOut), EFFORTS.includes(b.effort) ? b.effort : '');
    if (b.key) {
      if (!keys) throw new Error('حفظ المفاتيح مش متاح هنا.');
      const key = String(b.key).trim();
      if (!/^[\x21-\x7e]{8,400}$/.test(key)) throw new Error('المفتاح شكله مش صحيح.');
      keys.set(id, key);
    }
    store.audit('provider_saved', { provider: id }); changed();
    return id;
  }

  // سطر لكل جزء: أول سطر اسم البرنامج والباقي معاملاته. ممنوع Claude من هنا (اشتراكك ما يتحولش لوسيط).
  function saveTool(b) {
    const name = String(b.name ?? '').trim().slice(0, 40);
    const parts = String(b.command ?? '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 20);
    if (!name || !parts.length) throw new Error('اكتب الاسم والأمر.');
    if (parts.some((x) => /claude|anthropic/i.test(x))) throw new Error('Claude ما يتربطش من هنا. استعمله من تطبيقه.');
    const id = `tool-${name.toLowerCase().replace(/[^a-z0-9]+/g, '') || Date.now()}`.slice(0, 30);
    store.run('INSERT INTO providers(id,name,base_url,model,paid,enabled) VALUES(?,?,?,?,0,1) ON CONFLICT(id) DO UPDATE SET name=excluded.name, base_url=excluded.base_url, model=excluded.model, enabled=1',
      id, name, `cmd:${JSON.stringify(parts)}`, parts[0]);
    store.audit('tool_brain_saved', { provider: id }); changed();
    return id;
  }

  const spentToday = () => store.get('SELECT COALESCE(SUM(cost),0) c FROM calls WHERE created_at >= ?', `${new Date().toISOString().slice(0, 10)}T00:00:00`).c;

  async function complete(provider, { prompt, signal }) {
    if (provider.base_url.startsWith('cmd:')) return runTool(provider, { prompt, signal });
    const headers = { 'content-type': 'application/json' };
    const key = keys?.get(provider.id);
    if (key) headers.authorization = `Bearer ${key}`;
    const res = await fetchFn(`${provider.base_url}/chat/completions`, {
      method: 'POST', headers, redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(600_000)].filter(Boolean)),
      body: JSON.stringify({ model: provider.model, messages: [{ role: 'user', content: prompt }], ...(provider.effort ? { reasoning_effort: provider.effort } : {}) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`«${provider.name}» رد بخطأ ${res.status}: ${redact(String(data.error?.message ?? data.error ?? '')).slice(0, 200)}`);
    const text = data.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim()) throw new Error(`«${provider.name}» مارجعش رد.`);
    return { text: text.trim(), usage: { in: data.usage?.prompt_tokens ?? null, out: data.usage?.completion_tokens ?? null }, model: provider.model };
  }

  // صورة من وصف عن طريق مزود سحابي (واجهة images المتوافقة مع OpenAI). المدفوع محتاج موافقة صريحة لكل صورة.
  async function image({ id, model, prompt, approved }) {
    const provider = get(id);
    if (!provider) throw new Error('اختار مزود من «العقول».');
    const text = String(prompt ?? '').trim().slice(0, 4000);
    const name = String(model ?? '').trim().slice(0, 100);
    if (!text || !name) throw new Error('اكتب الوصف واسم نموذج الصور.');
    if (provider.paid) {
      if (approved !== true) throw new Error('المزود مدفوع: لازم توافق على الصرف.');
      if (spentToday() >= Number(store.setting('spendCap', 0))) throw new Error('سقف المصروف اليومي خلص أو صفر. غيّره من «العقول».');
    }
    const key = keys?.get(provider.id);
    const started = Date.now();
    const res = await fetchFn(`${provider.base_url}/images/generations`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(300_000),
      headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model: name, prompt: text, n: 1, response_format: 'b64_json' }),
    });
    const data = await res.json().catch(() => ({}));
    const b64 = data.data?.[0]?.b64_json;
    const ok = res.ok && typeof b64 === 'string' && /^[A-Za-z0-9+/=]{100,}$/.test(b64);
    store.run('INSERT INTO calls(engine,model,cost,ms,ok,error,created_at) VALUES(?,?,0,?,?,?,?)', `api:${provider.id}`, name, Date.now() - started, ok ? 1 : 0, ok ? null : `صورة: ${res.status}`, now());
    if (!ok) throw new Error(`«${provider.name}» مارجعش صورة (${res.status}): ${redact(String(data.error?.message ?? '')).slice(0, 200)}`);
    return { image: b64 };
  }

  const auth = (provider) => { const key = keys?.get(provider.id); return key ? { authorization: `Bearer ${key}` } : {}; };

  async function models(id) {
    const provider = get(id);
    if (!provider) throw new Error('المزود مش موجود.');
    const res = await fetchFn(`${provider.base_url}/models`, { headers: auth(provider), redirect: 'error', signal: AbortSignal.timeout(30_000) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`«${provider.name}» رد بخطأ ${res.status}.`);
    return (data.data ?? []).map((m) => String(m.id)).slice(0, 300);
  }

  // المدفوع محتاج موافقتك في كل مرة وتحت سقف اليوم.
  function payable(provider, approved) {
    if (!provider.paid) return;
    if (approved !== true) throw new Error('المزود مدفوع: لازم توافق على الصرف.');
    if (spentToday() >= Number(store.setting('spendCap', 0))) throw new Error('سقف المصروف اليومي خلص أو صفر. غيّره من «العقول».');
  }

  async function media(id, path, model, approved, init) {
    const provider = get(id);
    if (!provider) throw new Error('اختار مزود من «العقول».');
    if (!String(model ?? '').trim()) throw new Error('اكتب اسم النموذج.');
    payable(provider, approved);
    const started = Date.now();
    const res = await fetchFn(`${provider.base_url}${path}`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(300_000), ...init, headers: { ...init.headers, ...auth(provider) } });
    store.run('INSERT INTO calls(engine,model,cost,ms,ok,error,created_at) VALUES(?,?,0,?,?,?,?)', `api:${provider.id}`, String(model).slice(0, 100), Date.now() - started, res.ok ? 1 : 0, res.ok ? null : `وسايط: ${res.status}`, now());
    if (!res.ok) throw new Error(`«${provider.name}» رد بخطأ ${res.status}: ${redact(await res.text()).slice(0, 200)}`);
    return res;
  }

  // صوت من نص (واجهة audio/speech).
  async function speech({ id, model, voice, text, approved }) {
    const input = String(text ?? '').trim().slice(0, 4000);
    if (!input) throw new Error('اكتب النص.');
    const res = await media(id, '/audio/speech', model, approved, { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, input, voice: String(voice || 'alloy').slice(0, 60) }) });
    const audio = Buffer.from(await res.arrayBuffer());
    if (audio.length < 100) throw new Error('مارجعش صوت.');
    return { audio: audio.toString('base64') };
  }

  // تعديل صورة بوصف (تصوير منتج، إعادة تصميم غرفة، تغيير أسلوب).
  async function edit({ id, model, prompt, picture, approved }) {
    const text = String(prompt ?? '').trim().slice(0, 4000);
    const bytes = Buffer.from(String(picture ?? ''), 'base64');
    if (!text || bytes.length < 100) throw new Error('اختار صورة واكتب المطلوب.');
    const form = new FormData();
    form.set('model', String(model)); form.set('prompt', text);
    form.set('image', new Blob([bytes], { type: 'image/png' }), 'in.png');
    const res = await media(id, '/images/edits', model, approved, { body: form, headers: {} });
    const b64 = (await res.json().catch(() => ({}))).data?.[0]?.b64_json;
    if (!b64) throw new Error('المزود مارجعش صورة.');
    return { image: b64 };
  }

  // الموجّه: المجاني بالترتيب، وأول واحد يرد. عمره ما يصرف على مدفوع.
  async function route(args) {
    const free = store.all("SELECT * FROM providers WHERE enabled=1 AND paid=0 AND base_url NOT LIKE 'cmd:%' ORDER BY rowid");
    if (!free.length) throw new Error('الموجّه محتاج مزود مجاني واحد على الأقل في «العقول».');
    let last;
    for (const provider of free) {
      try { return { ...(await complete(provider, args)), cost: 0 }; } catch (e) { last = e; if (args.signal?.aborted) break; }
    }
    throw last;
  }

  return {
    image, models, speech, edit, route, saveTool,
    get, save, spentToday,
    list: () => store.all('SELECT * FROM providers ORDER BY name'),
    remove(id) {
      store.run('DELETE FROM providers WHERE id=?', String(id));
      keys?.set(String(id), '');
      store.audit('provider_removed', { provider: String(id) }); changed();
    },
    // المحرك «api:<id>». المدفوع بيتوقف عند سقف اليوم.
    isLocal(id) { const p = get(id); return !!p && isLocal(p.base_url); },
    engine(name) {
      if (name === 'api:router') return route;
      const provider = name.startsWith('api:') && get(name.slice(4));
      if (!provider) return null;
      return async (args) => {
        const cap = Number(store.setting('spendCap', 0));
        if (provider.paid && spentToday() >= cap) throw new Error(`سقف المصروف اليومي (${cap}$) خلص. غيّره من «العقول».`);
        const cacheKey = store.setting('respCache', false) && `${provider.id}|${provider.model}|${args.prompt}`;
        const hit = cacheKey && cache.get(cacheKey);
        if (hit && Date.now() - hit.at < 86_400_000) return { ...hit.out, cost: 0, usage: { in: 0, out: 0 } };
        const out = await complete(provider, args);
        if (cacheKey) cache.set(cacheKey, { at: Date.now(), out });
        out.cost = ((out.usage.in ?? 0) * provider.price_in + (out.usage.out ?? 0) * provider.price_out) / 1e6;
        return out;
      };
    },
    log(entry) {
      store.run('INSERT INTO calls(task_id,agent_id,engine,model,in_tokens,out_tokens,cost,ms,ok,error,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
        entry.task, entry.agent, entry.engine, entry.model ?? null, entry.usage?.in ?? null, entry.usage?.out ?? null, entry.cost ?? 0, entry.ms, entry.ok ? 1 : 0, entry.error ?? null, now());
    },
    calls: () => store.all('SELECT * FROM calls ORDER BY id DESC LIMIT 100'),
    agentTotals: () => store.all('SELECT agent_id, COUNT(*) AS total, SUM(ok=0) AS failed, SUM(COALESCE(in_tokens,0)+COALESCE(out_tokens,0)) AS tokens, SUM(cost) AS cost FROM calls GROUP BY agent_id ORDER BY total DESC'),
    totals: () => store.all('SELECT engine, COUNT(*) AS total, SUM(ok=0) AS failed, SUM(in_tokens) AS in_tokens, SUM(out_tokens) AS out_tokens, SUM(cost) AS cost, CAST(AVG(ms) AS INTEGER) AS ms FROM calls GROUP BY engine ORDER BY total DESC'),
    // Ollama شغال على جهازك؟ نضيف نماذجه لوحدنا.
    async discover() {
      let data;
      try { data = await (await fetchFn('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(3000) })).json(); }
      catch { throw new Error('Ollama مش شغال على الجهاز.'); }
      const models = (data.models ?? []).slice(0, 20);
      for (const m of models) save({ id: `ollama-${m.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`.slice(0, 30), name: `Ollama ${m.name}`, model: m.name, baseUrl: 'http://127.0.0.1:11434/v1' });
      return { found: models.length };
    },
  };
}
