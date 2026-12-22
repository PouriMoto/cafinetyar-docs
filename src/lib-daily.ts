// انتخاب روزانه (ویترین صفحه اول): هر روز به وقت تهران یک «بذر» تازه، با بیلد روزانه.
// برای تست روز دیگر: SHOWCASE_DATE=2026-12-25 npm run build
export const tehranDay = (d: Date = new Date()): string =>
  process.env.SHOWCASE_DATE || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

export const jalaliLabel = (day: string): string =>
  new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', day: 'numeric', month: 'long' }).format(new Date(day + 'T12:00:00Z'));

function xmur3(s: string) { let h = 1779033703 ^ s.length; for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); } return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^= h >>> 16) >>> 0; }; }
export function rng(seed: string) { let a = xmur3(seed)(); return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** بُر زدن وزن‌دار (Efraimidis–Spirakis): وزن بیشتر = شانس بیشتر برای جلوتر آمدن */
export function weightedShuffle<T>(items: T[], weight: (x: T) => number, rand: () => number): T[] {
  return items.map((x) => ({ x, k: -Math.log(Math.max(rand(), 1e-12)) / Math.max(weight(x), 0.01) })).sort((a, b) => a.k - b.k).map((o) => o.x);
}
