// مؤشر أسلوبي لاحتمال إن النص مكتوب بآلة. مؤشر ضعيف مش حكم، لحد ما النموذج المتدرّب يخلص.
const STOCK = ['في الختام', 'في النهاية', 'من الجدير بالذكر', 'تجدر الإشارة', 'علاوة على ذلك', 'بالإضافة إلى ذلك', 'في هذا السياق', 'يلعب دور', 'دورا محوريا', 'دورًا محوريًا', 'في عالمنا', 'لا شك أن', 'بشكل عام', 'على سبيل المثال', 'من ناحية أخرى', 'يعد من أهم', 'يُعد', 'بشكل كبير', 'in conclusion', 'furthermore', 'moreover', 'delve', 'it is important to note', 'tapestry'];
const plain = (s) => s.replace(/[\u064B-\u065F\u0670]/g, '');

export function analyze(input) {
  const text = String(input ?? '').trim();
  const words = plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.length < 80) return { verdict: 'غير محسوم', score: null, words: words.length, signals: ['النص أقصر من 80 كلمة، مش كفاية.'] };
  const sentences = text.split(/[.!؟?\n]+/).map((s) => s.trim().split(/\s+/).filter(Boolean).length).filter((n) => n > 1);
  const mean = sentences.reduce((a, b) => a + b, 0) / (sentences.length || 1);
  const spread = Math.sqrt(sentences.reduce((a, n) => a + (n - mean) ** 2, 0) / (sentences.length || 1)) / (mean || 1);
  const flat = plain(text).toLowerCase();
  const stock = STOCK.filter((p) => flat.includes(plain(p)));
  const window = words.slice(0, 400);
  const variety = new Set(window).size / window.length;
  const signals = [];
  let score = 40;
  if (sentences.length >= 5 && spread < 0.35) { score += 20; signals.push('الجمل متقاربة الطول جدًا.'); }
  if (spread > 0.7) { score -= 15; signals.push('أطوال الجمل متفاوتة، وده أقرب لكتابة بشر.'); }
  if (stock.length) { score += Math.min(stock.length * 8, 30); signals.push(`عبارات جاهزة متكررة في كتابة الآلات: ${stock.join('، ')}`); }
  if (variety < 0.5) { score += 10; signals.push('تنوع المفردات قليل.'); }
  if (/(قال|حدثنا|أخبرنا|رحمه الله|رضي الله)/.test(flat)) { score -= 15; signals.push('فيه أسلوب إسناد ونقل تراثي.'); }
  score = Math.min(Math.max(score, 5), 90);
  return { score, words: words.length, signals, verdict: score >= 65 ? 'مائل لكتابة آلة (مؤشر ضعيف)' : score <= 35 ? 'مائل لكتابة بشر (مؤشر ضعيف)' : 'غير محسوم' };
}
