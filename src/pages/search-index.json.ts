import { publicGuides, catList, json } from '../lib-api';
import tabler from '@iconify-json/tabler/icons.json';
import { url, catBySlug, guideIcon } from '../utils';

// فهرست جستجوی سایت (سمت مرورگر). فایل API برای ایجنت‌ها جداست: /api/search.json
// ساختار: { icons: {نام: بدنه SVG}, docs: [...] }. فیلدهای docs: i آیکون · n رنگ دسته · c کد · t عنوان · d توضیح · k عنوان دسته · s شناسه دسته · p سامانه · h سرفصل‌ها · x متن · u آدرس
const plain = (b: string) =>
  b
    .replace(/^```[\s\S]*?^```/gm, ' ')
    .replace(/^:{3,4}\w+\[(.*)\]\s*$/gm, '$1. ')
    .replace(/^:{3,4}\w*\s*$/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?/gm, '')
    .replace(/[*_`>|~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const headings = (b: string) =>
  [...b.matchAll(/^(?:#{2,3}\s+(.*)|:{3,4}step\[(.*)\])\s*$/gm)].map((m) => (m[1] ?? m[2]).replace(/[*_`]/g, '')).join(' | ');

export async function GET() {
  const catTitle = Object.fromEntries(catList.map((c) => [c.slug, c.title]));
  const guides = await publicGuides();
  const icons: Record<string, string> = {};
  const docs = guides.map((g) => {
    const cat = catBySlug[g.category];
    const i = guideIcon(g.title, cat?.ti ?? 'file-text');
    for (const n of [i, 'chevron-left']) icons[n] = (tabler.icons as Record<string, { body: string }>)[n]?.body ?? '';
    return {
      c: g.code,
      t: g.title,
      d: g.description,
      k: catTitle[g.category] ?? g.category,
      s: g.category,
      p: g.portal,
      h: headings(g.body),
      x: plain(g.body).slice(0, 2000),
      u: url(`/guides/${g.id}/`),
      i,
      n: cat?.tone ?? 'blue',
    };
  });
  return json({ icons, docs });
}
