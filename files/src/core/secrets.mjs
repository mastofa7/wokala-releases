// فلتر الأسرار: بيشتغل على أي حزمة خارجة لعقل خارجي وعلى سجل التدقيق.
const PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\b(sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/g,
  /\bya29\.[0-9A-Za-z_-]{20,}/g,
  /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  /((?:password|passwd|secret|token|api[_-]?key|كلمة\s*(?:السر|المرور))\s*[:=]\s*)[^\s"',،]+/gi,
];

export function redact(text) {
  return PATTERNS.reduce((out, re) => out.replace(re, (m, label) => (typeof label === 'string' && /[:=]\s*$/.test(label) ? label : '') + '[محجوب]'), String(text ?? ''));
}
