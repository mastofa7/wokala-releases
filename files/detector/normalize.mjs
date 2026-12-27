// توحيد النص العربي. لازم يفضل مطابق حرف بحرف لخلية `normalize` في نوتبوك Colab
// (الاختبار detector.test.mjs بيقارن الاتنين). أي تعديل هنا يتعمل هناك ويتعاد التدريب.
export const NORMALIZATION_VERSION = 1;

const WS = '[\\t\\n\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]';
const DIACRITICS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e8\u06ea-\u06ed\u08d3-\u08e1\u08e3-\u08ff]/g;
const INVISIBLE = /[\u0640\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;
const QUOTES = /[\u00ab\u00bb\u201c\u201d\u201e\ufd3e\ufd3f]/g;
const PAGE_MARK = /[\[(] ?(?:ص|ج) ?[:\/]? ?[0-9]+[^\]\)\n]{0,15}[\])]/g;
const NOTE_REF = /[\[(] ?[0-9]{1,4} ?[\])]/g;
const LIST_MARK = /^[ \t]*(?:#{1,6}|[-*•●▪]|[0-9]{1,3}[.)\-])[ \t]+/gm;
const MARKDOWN = /[*#`_~]/g;
const SPACES = new RegExp(`${WS}+`, 'g');

export function normalize(text) {
  return String(text)
    .replace(/\r\n?|\u2028|\u2029/g, '\n')
    .normalize('NFKC')
    .replace(DIACRITICS, '')
    .replace(INVISIBLE, '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(QUOTES, '"')
    .replace(PAGE_MARK, ' ')
    .replace(NOTE_REF, ' ')
    .replace(LIST_MARK, '')
    .replace(MARKDOWN, '')
    .replace(SPACES, ' ')
    .replace(/^ | $/g, '');
}
