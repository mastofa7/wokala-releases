// بحث علمي (OpenAlex وبديله Crossref، من غير مفتاح)، ومتابعة أخبار RSS، وفحص صفحة ويب.
import { assertPublic, fetchPage } from './portability.mjs';

const clean = (s) => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

async function json(url, fetchFn) {
  const res = await fetchFn(url, { signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'WokalaReader/1.0' } });
  if (!res.ok) throw new Error(`مصدر البحث رد بـ ${res.status}.`);
  return res.json();
}

// الملخص عند OpenAlex بيتخزن كفهرس كلمات، فبنركّبه تاني.
const rebuild = (index) => (index
  ? Object.entries(index).flatMap(([w, at]) => at.map((i) => [i, w])).sort((a, b) => a[0] - b[0]).map((x) => x[1]).join(' ')
  : '');

export async function searchPapers(query, { fetchFn = fetch, since = null } = {}) {
  const q = String(query ?? '').trim().slice(0, 300);
  if (!q) throw new Error('اكتب كلمات البحث.');
  const filter = since ? `&filter=from_publication_date:${encodeURIComponent(since)}&sort=publication_date:desc` : '';
  try {
    const data = await json(`https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=20${filter}`, fetchFn);
    return data.results.map((w) => ({
      title: clean(w.title) || '(بلا عنوان)', authors: (w.authorships ?? []).slice(0, 6).map((a) => a.author?.display_name).filter(Boolean),
      year: w.publication_year ?? null, venue: w.primary_location?.source?.display_name ?? '', doi: w.doi?.replace('https://doi.org/', '') ?? '',
      url: w.open_access?.oa_url || w.doi || w.id, cited: w.cited_by_count ?? 0, retracted: w.is_retracted === true, open: w.open_access?.is_oa === true,
      abstract: rebuild(w.abstract_inverted_index).slice(0, 3000), source: 'OpenAlex',
    }));
  } catch {
    const data = await json(`https://api.crossref.org/works?query=${encodeURIComponent(q)}&rows=20${since ? `&filter=from-pub-date:${encodeURIComponent(since)}` : ''}`, fetchFn);
    return data.message.items.map((w) => ({
      title: clean(w.title?.[0]) || '(بلا عنوان)', authors: (w.author ?? []).slice(0, 6).map((a) => [a.given, a.family].filter(Boolean).join(' ')),
      year: w.issued?.['date-parts']?.[0]?.[0] ?? null, venue: w['container-title']?.[0] ?? '', doi: w.DOI ?? '',
      url: w.DOI ? `https://doi.org/${w.DOI}` : w.URL, cited: w['is-referenced-by-count'] ?? 0, retracted: false, open: false,
      abstract: clean(w.abstract).slice(0, 3000), source: 'Crossref',
    }));
  }
}

const paper = (w) => ({
  title: clean(w.title) || '(بلا عنوان)', authors: (w.authorships ?? []).slice(0, 6).map((a) => a.author?.display_name).filter(Boolean),
  year: w.publication_year ?? null, venue: w.primary_location?.source?.display_name ?? '', doi: w.doi?.replace('https://doi.org/', '') ?? '',
  url: w.open_access?.oa_url || w.doi || w.id, cited: w.cited_by_count ?? 0, retracted: w.is_retracted === true, open: w.open_access?.is_oa === true,
  abstract: rebuild(w.abstract_inverted_index).slice(0, 3000), source: 'OpenAlex',
});

// اللي استشهدوا بالورقة، والأوراق المرتبطة بيها. التصنيف «مؤيد أو معارض» مش موجود عند المصدر.
export async function relatedPapers(doi, kind, { fetchFn = fetch } = {}) {
  const id = String(doi ?? '').trim();
  if (!/^10\.\S{3,200}$/.test(id)) throw new Error('الورقة دي ملهاش DOI.');
  const work = await json(`https://api.openalex.org/works/doi:${encodeURIComponent(id)}`, fetchFn);
  const key = String(work.id ?? '').split('/').pop();
  const filter = kind === 'related' ? `openalex:${(work.related_works ?? []).map((u) => u.split('/').pop()).slice(0, 20).join('|')}` : `cites:${key}`;
  if (filter === 'openalex:') return [];
  const data = await json(`https://api.openalex.org/works?filter=${filter}&per-page=20&sort=cited_by_count:desc`, fetchFn);
  return data.results.map(paper);
}

export const citation = (p) => `${p.authors.join('، ') || 'بلا مؤلف'}. «${p.title}».${p.venue ? ` ${p.venue}.` : ''}${p.year ? ` ${p.year}.` : ''}${p.doi ? ` https://doi.org/${p.doi}` : ''}`;

// قراءة RSS وAtom من غير مكتبة: العنوان والرابط والتاريخ والمقتطف بس.
export function parseFeed(xml) {
  const unwrap = (s) => clean(String(s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&'));
  const tag = (block, name) => block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'))?.[1];
  const items = [...xml.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi)].slice(0, 30).map(([block]) => ({
    title: unwrap(tag(block, 'title')),
    url: unwrap(tag(block, 'link')) || block.match(/<link[^>]*href="([^"]+)"/i)?.[1] || '',
    date: unwrap(tag(block, 'pubDate') ?? tag(block, 'updated') ?? tag(block, 'published')),
    summary: unwrap(tag(block, 'description') ?? tag(block, 'summary')).slice(0, 500),
  })).filter((x) => x.title);
  return { title: unwrap(tag(xml.replace(/<(item|entry)[\s>][\s\S]*/i, ''), 'title')), items };
}

async function download(url, { fetchFn, resolve }, limit = 3 * 1024 ** 2) {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(current, resolve);
    const res = await fetchFn(current, { redirect: 'manual', signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'WokalaReader/1.0' } });
    if (res.status >= 300 && res.status < 400) { current = new URL(res.headers.get('location'), current).href; continue; }
    if (!res.ok) throw new Error(`الموقع رد بـ ${res.status}.`);
    const chunks = []; let size = 0;
    for await (const c of res.body) { size += c.length; if (size > limit) throw new Error('الملف كبير.'); chunks.push(c); }
    return { text: Buffer.concat(chunks).toString('utf8'), url: current, headers: res.headers };
  }
  throw new Error('تحويلات كتير.');
}

export async function fetchFeed(url, { fetchFn = fetch, resolve } = {}) {
  const { text } = await download(url, { fetchFn, resolve });
  const feed = parseFeed(text);
  if (!feed.items.length) throw new Error('الرابط ده مش خلاصة RSS أو Atom.');
  return feed;
}

// فحص أساسي للظهور في البحث وإتاحة الوصول، من HTML الصفحة بس.
export function checkHtml(html, url = '') {
  const findings = [];
  const add = (ok, area, label, detail = '') => findings.push({ ok, area, label, detail });
  const title = clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
  add(title.length >= 10 && title.length <= 65, 'seo', 'عنوان الصفحة بين 10 و65 حرف', `${title.length}: ${title}`);
  const meta = html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)/i)?.[1] ?? '';
  add(meta.length >= 50 && meta.length <= 170, 'seo', 'وصف الصفحة بين 50 و170 حرف', `${meta.length}`);
  const h1 = (html.match(/<h1[\s>]/gi) ?? []).length;
  add(h1 === 1, 'seo', 'عنوان رئيسي h1 واحد', `${h1}`);
  add(/<link[^>]+rel=["']canonical["']/i.test(html), 'seo', 'رابط أساسي canonical');
  add(/<meta[^>]+property=["']og:/i.test(html), 'seo', 'بيانات المشاركة Open Graph');
  add(url.startsWith('https:'), 'seo', 'الموقع على HTTPS');
  add(/<meta[^>]+name=["']viewport["']/i.test(html), 'access', 'مناسب للموبايل (viewport)');
  add(/<html[^>]+lang=/i.test(html), 'access', 'لغة الصفحة محددة');
  const images = html.match(/<img\b[^>]*>/gi) ?? [];
  const noAlt = images.filter((i) => !/\balt=/i.test(i)).length;
  add(noAlt === 0, 'access', 'كل الصور ليها وصف بديل', `${noAlt} من ${images.length} ناقصة`);
  const inputs = (html.match(/<(input|select|textarea)\b[^>]*>/gi) ?? []).filter((i) => !/type=["'](hidden|submit|button|image)["']/i.test(i));
  const labels = (html.match(/<label\b/gi) ?? []).length;
  const unnamed = inputs.filter((i) => !/aria-label|title=/i.test(i)).length;
  add(unnamed <= labels, 'access', 'خانات الإدخال ليها أسماء', `${inputs.length} خانة، ${labels} تسمية`);
  add(!/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?["',\s]/i.test(html), 'access', 'التكبير مش ممنوع');
  const vague = (html.match(/<a\b[^>]*>\s*(اضغط هنا|هنا|المزيد|click here|read more|here)\s*<\/a>/gi) ?? []).length;
  add(vague === 0, 'access', 'نص الروابط واضح', `${vague} رابط مبهم`);
  return { title, findings, passed: findings.filter((f) => f.ok).length };
}

export async function checkPage(url, { fetchFn = fetch, resolve } = {}) {
  const page = await download(url, { fetchFn, resolve });
  return checkHtml(page.text, page.url);
}

export { fetchPage };
