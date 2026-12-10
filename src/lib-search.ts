// منطق جستجو (مشترک بین صفحه /search/ و پیشنهادهای زنده). فقط توابع خالص، بدون import از astro.
import { fold, variants } from './lib-fold';

export type Doc = { c: string; t: string; d: string; k: string; s: string; p: string; h: string; x: string; u: string; i: string; n: string };
export type Item = Doc & { ft: string; fd: string; fh: string; fm: string; fx: string; fc: string };
export type Hit = { it: Item; score: number };
export type Index = { icons: Record<string, string>; docs: Doc[] };

export const prepare = (docs: Doc[]): Item[] =>
  docs.map((d) => ({ ...d, ft: fold(d.t), fd: fold(d.d), fh: fold(d.h), fx: fold(d.x), fc: fold(d.c), fm: fold(`${d.k} ${d.p}`) }));

export const svg = (icons: Record<string, string>, name: string, cls = '') =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] ?? ''}</svg>`;

// امتیاز: کد > عنوان > توضیح > سرفصل > دسته/سامانه > متن
function scoreToken(it: Item, tok: string): number {
  let best = 0;
  for (const v of variants(tok)) {
    let s = 0;
    if (it.fc === v) s = 120;
    else if (it.fc.startsWith(v)) s = 90;
    const ti = it.ft.indexOf(v);
    if (ti >= 0) s = Math.max(s, 40 + (ti === 0 || it.ft[ti - 1] === ' ' ? 20 : 0));
    if (it.fd.includes(v)) s = Math.max(s, 18);
    if (it.fh.includes(v)) s = Math.max(s, 14);
    if (it.fm.includes(v)) s = Math.max(s, 10);
    if (it.fx.includes(v)) s = Math.max(s, 5);
    best = Math.max(best, s);
  }
  return best;
}

export function search(items: Item[], q: string): { hits: Hit[]; loose: boolean; toks: string[] } {
  const toks = fold(q).split(' ').filter(Boolean);
  if (!toks.length) return { hits: [], loose: false, toks };
  const run = (strict: boolean) => {
    const out: Hit[] = [];
    for (const it of items) {
      let total = 0;
      let miss = 0;
      for (const t of toks) {
        const s = scoreToken(it, t);
        if (!s) miss++;
        total += s;
      }
      if (strict ? miss === 0 : miss < toks.length) {
        if (toks.length > 1 && it.ft.includes(toks.join(' '))) total += 30;
        out.push({ it, score: total - miss * 8 - it.ft.length / 25 });
      }
    }
    return out.sort((a, b) => b.score - a.score || a.it.c.localeCompare(b.it.c));
  };
  let hits = run(true);
  let loose = false;
  if (!hits.length && toks.length > 1) {
    hits = run(false);
    loose = hits.length > 0;
  }
  return { hits, loose, toks };
}
