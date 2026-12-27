// استوديو التصميم (الوكيل يكتب SVG أو HTML ويتعرض معزول)، وفيديو من شرايح بصوت، وفحص رسالة تصيد.
import { h } from './dom.js';

export const DESIGN_KINDS = [['logo', 'شعار', 'شعار بصيغة SVG واحدة، نصه عربي صحيح'], ['post', 'منشور أو إعلان', 'تصميم منشور 1080x1080 بصيغة SVG'], ['info', 'إنفوجرافيك', 'إنفوجرافيك بصيغة SVG يلخص المعلومات'], ['page', 'صفحة ويب', 'صفحة HTML واحدة كاملة بستايل داخلي ومتجاوبة، من غير سكربت ولا روابط خارجية'], ['ui', 'واجهة أولية', 'نموذج أولي لواجهة بصيغة HTML بستايل داخلي، من غير سكربت']];
export const DESIGN_MARK = 'تصميم:';

export function designSource(result) {
  const text = String(result ?? '');
  const svg = text.match(/<svg[\s\S]*<\/svg>/i)?.[0];
  const html = text.match(/<!doctype html[\s\S]*<\/html>|<html[\s\S]*<\/html>/i)?.[0];
  return html ? { kind: 'html', source: html } : svg ? { kind: 'svg', source: svg } : null;
}

// علامات التصيد الشائعة في نص رسالة. قراءة محلية بس، ومش حكم نهائي.
export function phishingSigns(text) {
  const value = String(text ?? '');
  const signs = [];
  const links = [...value.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)].map((m) => m[0]);
  for (const link of links.slice(0, 30)) {
    let url;
    try { url = new URL(link); } catch { continue; }
    if (url.username) signs.push(`رابط فيه اسم قبل @ للتمويه: ${link}`);
    if (/^\d+(\.\d+){3}$/.test(url.hostname)) signs.push(`رابط بعنوان أرقام مش اسم موقع: ${url.hostname}`);
    if (url.hostname.split('.').some((p) => p.startsWith('xn--'))) signs.push(`اسم موقع بحروف مشابهة (punycode): ${url.hostname}`);
    if (url.protocol === 'http:') signs.push(`رابط من غير تشفير: ${url.hostname}`);
    if (/^(bit\.ly|tinyurl\.com|t\.co|cutt\.ly|is\.gd|rb\.gy)$/i.test(url.hostname)) signs.push(`رابط مختصر يخفي وجهته: ${url.hostname}`);
  }
  if (/(خلال|مهلة)\s*\d+\s*(ساعة|دقيقة)|فور[اًا]|عاجل|سيتم إيقاف|تم تعليق|urgent|immediately|suspended|verify your/i.test(value)) signs.push('بيستعجلك أو يهددك بإيقاف.');
  if (/كلمة (السر|المرور)|رمز التحقق|رقم البطاقة|password|one[- ]time|OTP|card number/i.test(value)) signs.push('بيطلب كلمة سر أو رمز أو بيانات بطاقة.');
  if (/(ربحت|جائزة|مبروك|هدية مجانية)|you (have )?won|free gift/i.test(value)) signs.push('وعد بجائزة أو هدية.');
  return { links: links.length, signs: [...new Set(signs)] };
}

export function createStudioViews({ t, state, drafts, render, field, button, card, act, api, token }) {
  const design = () => {
    const kind = drafts.get('ds-kind') ?? 'logo';
    const select = h('select', { class: 'narrow', onchange: (e) => drafts.set('ds-kind', e.target.value) }, DESIGN_KINDS.map(([v, l]) => h('option', { value: v }, l)));
    select.value = kind;
    const last = state.tasks.find((x) => x.prompt.startsWith(DESIGN_MARK) && x.status === 'done');
    const found = last && designSource(last.result);
    return card(t('dsTitle'), h('p', { class: 'mute' }, t('dsNote')), h('div', { class: 'row' }, h('label', {}, t('dsKind')), select),
      h('div', { class: 'chips' }, [['صفحة هبوط لكتاب', 'web', 'صفحة هبوط لكتاب محقق: العنوان واسم المحقق ووصف مختصر وأبرز المزايا وزر الطلب.'], ['شعار دار نشر', 'logo', 'شعار لدار نشر تراثية باسم: '], ['غلاف كتاب', 'logo', 'غلاف كتاب تراثي بزخرفة إسلامية هادئة. العنوان: '], ['دعوة', 'logo', 'بطاقة دعوة لمجلس علمي. التاريخ والمكان: '], ['سيرة مختصرة', 'web', 'صفحة سيرة ذاتية لباحث: التعريف والأعمال المنشورة والتواصل.']].map(([name, k, text]) => button(name, () => { drafts.set('ds-kind', k); drafts.set('ds-ask', text); render(); }, 'chip'))),
      field('ds-ask', 'textarea', { rows: 3, placeholder: t('dsHint') }),
      button(t('dsMake'), () => {
        const ask = String(drafts.get('ds-ask') ?? '').trim();
        const spec = DESIGN_KINDS.find((k) => k[0] === (drafts.get('ds-kind') ?? 'logo'))[2];
        if (ask) act('task.submit', { mode: 'quick', prompt: `${DESIGN_MARK} ${ask}\nالمطلوب: ${spec}. أعد الكود فقط من غير شرح.` }, () => drafts.delete('ds-ask'));
      }, 'primary'),
      found && h('div', {},
        h('iframe', { class: 'design', sandbox: '', referrerpolicy: 'no-referrer', title: t('dsTitle'), src: `/preview?task=${last.id}&t=${encodeURIComponent(token)}` }),
        button(t('dsSave'), () => h('a', { href: URL.createObjectURL(new Blob([found.source], { type: found.kind === 'svg' ? 'image/svg+xml' : 'text/html' })), download: `تصميم.${found.kind === 'svg' ? 'svg' : 'html'}` }).click())));
  };

  // كل شريحة: أول سطر عنوانها، والباقي نقطها. سطر «---» يفصل بين الشرايح.
  const draw = (block) => {
    const canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = 720;
    const c = canvas.getContext('2d');
    const [title, ...lines] = block.split('\n').filter((x) => x.trim());
    c.fillStyle = '#10241f'; c.fillRect(0, 0, 1280, 720);
    c.direction = 'rtl'; c.textAlign = 'right'; c.fillStyle = '#7fd1b4'; c.font = 'bold 58px "Segoe UI", Tahoma'; c.fillText(title ?? '', 1190, 120, 1100);
    c.fillStyle = '#f2f2ee'; c.font = '38px "Segoe UI", Tahoma';
    lines.slice(0, 8).forEach((line, i) => c.fillText(`• ${line}`, 1180, 220 + i * 62, 1080));
    return { image: canvas.toDataURL('image/png').split(',')[1], text: [title, ...lines].join('. ') };
  };
  const video = () => card(t('vidTitle'), h('p', { class: 'mute' }, t('vidNote')), field('vd-text', 'textarea', { rows: 6, placeholder: t('vidHint') }),
    h('div', { class: 'row' }, button(t('vidMake'), async () => {
      const blocks = String(drafts.get('vd-text') ?? '').split(/^\s*---\s*$/m).map((b) => b.trim()).filter(Boolean);
      if (!blocks.length) return;
      drafts.set('vd-busy', true); render();
      try {
        const res = await fetch('/api/slides', { method: 'POST', headers: { 'x-ui-token': token }, body: JSON.stringify({ slides: blocks.slice(0, 20).map(draw) }) });
        if (!res.ok) throw new Error((await res.json()).error);
        h('a', { href: URL.createObjectURL(await res.blob()), download: 'درس.mp4' }).click();
      } catch (e) { alert(e.message); }
      drafts.delete('vd-busy'); render();
    }, 'primary'), drafts.get('vd-busy') && h('span', { class: 'mute' }, t('loading'))));

  const phishing = () => {
    const result = drafts.get('ph-out');
    return card(t('phTitle'), h('p', { class: 'mute' }, t('phNote')), field('ph-text', 'textarea', { rows: 4, placeholder: t('phHint') }),
      button(t('phRun'), () => { drafts.set('ph-out', phishingSigns(drafts.get('ph-text'))); render(); }),
      result && h('div', {}, h('p', {}, `${result.links} ${t('linksUnit')} · ${result.signs.length} ${t('phSigns')}`), h('ul', {}, result.signs.map((x) => h('li', { dir: 'auto' }, x)))));
  };

  let making = false;
  const image = () => {
    const list = state.providers ?? [];
    if (!list.length) return card(t('imgTitle'), h('p', { class: 'mute' }, t('imgNoProvider')));
    const select = h('select', { class: 'narrow', onchange: (e) => drafts.set('img-provider', e.target.value) }, list.map((p) => h('option', { value: p.id }, p.paid ? `${p.name} (${t('imgPaid')})` : p.name)));
    select.value = drafts.get('img-provider') ?? list[0].id;
    return card(t('imgTitle'), h('p', { class: 'mute' }, t('imgNote')), h('div', { class: 'row' }, select, field('img-model', 'input', { dir: 'ltr', placeholder: t('imgModel') })),
      field('img-prompt', 'textarea', { rows: 2, placeholder: t('imgPrompt') }),
      button(t('imgMake'), async () => {
        const provider = list.find((p) => p.id === select.value);
        if (provider.paid && !confirm(t('imgConfirm'))) return;
        if (making) return;
        making = true;
        try { drafts.set('img-data', (await api('image.make', { id: provider.id, model: drafts.get('img-model'), prompt: drafts.get('img-prompt'), approved: provider.paid ? true : undefined })).image); render(); }
        catch (e) { alert(e.message); }
        finally { making = false; }
      }, 'primary'),
      drafts.get('img-data') && h('div', {}, h('img', { class: 'generated', src: `data:image/png;base64,${drafts.get('img-data')}`, alt: '' }),
        h('a', { href: `data:image/png;base64,${drafts.get('img-data')}`, download: 'صورة.png' }, t('dsSave'))));
  };
  // صوت من نص، وتعديل صورة بوصف، بمفتاح مزودك.
  const provider = () => (state.providers ?? []).find((p) => p.id === drafts.get('img-provider')) ?? state.providers?.[0];
  const paidOk = (p) => !p.paid || confirm(t('imgConfirm'));
  const cloudMedia = async (name, extra, done) => {
    const p = provider();
    if (!p || making || !paidOk(p)) return;
    making = true;
    try { done(await api(name, { id: p.id, approved: p.paid ? true : undefined, ...extra })); render(); }
    catch (e) { alert(e.message); }
    finally { making = false; }
  };
  const speech = () => card(t('spTitle'), h('p', { class: 'mute' }, t('spNote')),
    h('div', { class: 'row' }, field('sp-model', 'input', { dir: 'ltr', placeholder: t('imgModel') }), field('sp-voice', 'input', { dir: 'ltr', placeholder: t('spVoice') })),
    field('sp-text', 'textarea', { rows: 2, placeholder: t('postText') }),
    button(t('spMake'), () => cloudMedia('media.speech', { model: drafts.get('sp-model'), voice: drafts.get('sp-voice'), text: drafts.get('sp-text') }, (o) => drafts.set('sp-data', o.audio)), 'primary'),
    drafts.get('sp-data') && h('div', {}, h('audio', { controls: true, src: `data:audio/mpeg;base64,${drafts.get('sp-data')}` }), h('a', { href: `data:audio/mpeg;base64,${drafts.get('sp-data')}`, download: 'صوت.mp3' }, t('dsSave'))));
  const editImage = () => card(t('edTitle'), h('p', { class: 'mute' }, t('edNote')),
    field('ed-model', 'input', { dir: 'ltr', placeholder: t('imgModel') }),
    h('input', { type: 'file', accept: 'image/png', onchange: (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { drafts.set('ed-picture', String(reader.result).split(',')[1]); drafts.set('ed-name', file.name); render(); };
      reader.readAsDataURL(file);
    } }),
    drafts.get('ed-name') && h('p', { class: 'mute' }, drafts.get('ed-name')),
    field('ed-prompt', 'textarea', { rows: 2, placeholder: t('edPrompt') }),
    button(t('edMake'), () => cloudMedia('media.edit', { model: drafts.get('ed-model'), prompt: drafts.get('ed-prompt'), picture: drafts.get('ed-picture') }, (o) => drafts.set('ed-data', o.image)), 'primary'),
    drafts.get('ed-data') && h('div', {}, h('img', { class: 'generated', src: `data:image/png;base64,${drafts.get('ed-data')}`, alt: '' }), h('a', { href: `data:image/png;base64,${drafts.get('ed-data')}`, download: 'تعديل.png' }, t('dsSave'))));
  const media = () => [image(), ...(state.providers?.length ? [speech(), editImage()] : [])];
  return () => [design(), ...(state.settings.media ? media() : []), video(), phishing()];
}
