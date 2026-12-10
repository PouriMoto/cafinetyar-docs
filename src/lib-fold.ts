// نرمال‌سازی متن فارسی برای جستجو (هم در build و هم در مرورگر استفاده می‌شود)
// قانون: فقط توابع خالص؛ هیچ import از astro یا فایل‌های داده نباید این‌جا باشد.

const MAP: Record<string, string> = {
  'ي': 'ی', 'ى': 'ی', 'ك': 'ک', 'ة': 'ه', 'ۀ': 'ه',
  'آ': 'ا', 'أ': 'ا', 'إ': 'ا',
  '\u200c': ' ', '\u200d': '', '\u200e': '', '\u200f': '', '\u0640': '',
  '،': ' ', '؛': ' ', '؟': ' ', '«': ' ', '»': ' ',
};
'۰۱۲۳۴۵۶۷۸۹'.split('').forEach((d, i) => (MAP[d] = String(i)));
'٠١٢٣٤٥٦٧٨٩'.split('').forEach((d, i) => (MAP[d] = String(i)));

const DIACRITIC = /[\u064B-\u065F\u0670]/;

/** نرمال‌سازی + نگاشت هر نویسه به جای آن در متن اصلی (برای هایلایت) */
export function foldMap(s: string): { n: string; map: number[] } {
  const out: string[] = [];
  const map: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (DIACRITIC.test(ch)) continue;
    const r = ch in MAP ? MAP[ch] : ch;
    for (const c of r) {
      out.push(c.toLowerCase());
      map.push(i);
    }
  }
  return { n: out.join(''), map };
}

export const fold = (s: string) => foldMap(s).n.replace(/\s+/g, ' ').trim();

export const toFaDigits = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** «ها» و «های» جمع را از انتهای کلمه جدا می‌کند تا «راهنماها» با «راهنما» پیدا شود */
export function variants(tok: string): string[] {
  const v = [tok];
  for (const suf of ['های', 'ها']) {
    if (tok.endsWith(suf) && tok.length - suf.length >= 3) v.push(tok.slice(0, -suf.length));
  }
  return v;
}

/** متن اصلی را با <mark> دور کلمه‌های پیدا شده برمی‌گرداند (خروجی HTML امن است) */
export function highlight(orig: string, toks: string[]): string {
  const { n, map } = foldMap(orig);
  const ranges: [number, number][] = [];
  for (const t of toks) {
    if (!t) continue;
    let i = n.indexOf(t);
    while (i >= 0) {
      ranges.push([map[i], map[i + t.length - 1] + 1]);
      i = n.indexOf(t, i + t.length);
    }
  }
  if (!ranges.length) return esc(orig);
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  let html = '';
  let pos = 0;
  for (const [a, b] of merged) {
    html += esc(orig.slice(pos, a)) + '<mark>' + esc(orig.slice(a, b)) + '</mark>';
    pos = b;
  }
  return html + esc(orig.slice(pos));
}

/** تکه‌ای از متن اطراف اولین کلمه پیدا شده؛ اگر نبود، رشته خالی */
export function snippet(text: string, toks: string[], len = 150): string {
  const { n, map } = foldMap(text);
  let best = -1;
  for (const t of toks) {
    if (!t) continue;
    const i = n.indexOf(t);
    if (i >= 0 && (best < 0 || i < best)) best = i;
  }
  if (best < 0) return '';
  let start = Math.max(0, map[best] - 50);
  if (start > 0) {
    const sp = text.indexOf(' ', start);
    if (sp > 0 && sp < map[best]) start = sp + 1;
  }
  let end = Math.min(text.length, start + len);
  if (end < text.length) {
    const sp = text.lastIndexOf(' ', end);
    if (sp > start + 40) end = sp;
  }
  return (start > 0 ? '… ' : '') + text.slice(start, end) + (end < text.length ? ' …' : '');
}
