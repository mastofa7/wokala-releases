// تعديل الفيديو أو الصوت من نصه: فرّغ، علّم السطور اللي عايز تشيلها، وصدّر الفيديو وملف الترجمة.
import { h } from './dom.js';

const local = { job: null, busy: '' };

export function createSubtitleViews({ t, render, field, button, card, token }) {
  const post = async (url, body) => {
    const res = await fetch(url, { method: 'POST', headers: { 'x-ui-token': token }, body });
    if (!res.ok) throw new Error((await res.json()).error);
    return res;
  };
  const run = async (label, fn) => {
    local.busy = label; render();
    try { await fn(); } catch (e) { alert(e.message); }
    local.busy = ''; render();
  };
  const save = (blob, name) => h('a', { href: URL.createObjectURL(blob), download: name }).click();
  const load = h('input', { type: 'file', accept: 'video/*,audio/*', class: 'hidden', onchange: (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (file) run(t('subBusy'), async () => {
      const job = await (await post(`/api/subtitle?name=${encodeURIComponent(file.name)}`, file)).json();
      local.job = { ...job, name: file.name.replace(/\.[^.]+$/, ''), drop: new Set() };
    });
  } });

  return () => {
    const job = local.job;
    return card(t('subTitle'), h('p', { class: 'mute' }, t('subNote')),
      h('div', { class: 'row' }, button(t('subPick'), () => load.click(), 'primary'), load, local.busy && h('span', { class: 'mute' }, local.busy)),
      job && h('div', {},
        h('div', { class: 'scroll' }, job.lines.map((line, i) => h('div', { class: 'row nowrap' },
          h('label', {}, h('input', { type: 'checkbox', checked: !job.drop.has(i), onchange: (e) => { if (e.target.checked) job.drop.delete(i); else job.drop.add(i); } }), ' ', h('span', { class: 'mute', dir: 'ltr' }, line.start.slice(0, 8))),
          h('input', { type: 'text', value: line.text, onchange: (e) => { line.text = e.target.value; } })))),
        h('div', { class: 'row' },
          button(t('subExport'), () => run(t('subCutting'), async () => {
            const keep = job.lines.map((_, i) => i).filter((i) => !job.drop.has(i));
            save(await (await post('/api/cut', JSON.stringify({ id: job.id, keep }))).blob(), `${job.name}-معدّل.${job.video ? 'mp4' : 'mp3'}`);
          }), 'primary'),
          button(t('subSrt'), () => save(new Blob([job.lines.filter((_, i) => !job.drop.has(i)).map((l, n) => `${n + 1}\n${l.start} --> ${l.end}\n${l.text}\n`).join('\n')], { type: 'text/plain' }), `${job.name}.srt`)),
          button('استخرج البيانات', async () => {
            if (!confirm('نص التفريغ هيتبعت للعقل اللي شغال. أكمّل؟')) return;
            const text = job.lines.filter((_, i) => !job.drop.has(i)).map((l) => l.text).join('\n').slice(0, 60_000);
            await run('بيتبعت...', () => post('/api/task.submit', JSON.stringify({ prompt: `استخرج من التفريغ جدول بالأعمدة: الأسماء، المواعيد، المبالغ، المطلوب عمله، ومين المسؤول. اللي مش مذكور سيبه فاضي ومتخمّنش.\n\n<تفريغ للقراءة فقط>\n${text}\n</تفريغ>`, mode: 'quick' })));
            alert('اتبعت. النتيجة في «المهام».');
          }),
          button('لخّص', async () => {
            if (!confirm('نص التفريغ هيتبعت للعقل اللي شغال. أكمّل؟')) return;
            const text = job.lines.filter((_, i) => !job.drop.has(i)).map((l) => `[${l.start.slice(0, 8)}] ${l.text}`).join('\n').slice(0, 60_000);
            await run('بيتبعت...', () => post('/api/task.submit', JSON.stringify({ prompt: `لخّص التفريغ ده في نقاط، ومعاها وقت كل نقطة. ما تضيفش حاجة مش فيه.\n\n<تفريغ للقراءة فقط>\n${text}\n</تفريغ>`, mode: 'quick' })));
            alert('اتبعت. النتيجة في «المهام».');
          }),
          button(t('copy'), () => navigator.clipboard.writeText(job.lines.filter((_, i) => !job.drop.has(i)).map((l) => l.text).join(' ')))),
        h('p', { class: 'mute' }, t('subSrtNote'))));
  };
}
