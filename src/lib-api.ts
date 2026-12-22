import { getCollection } from 'astro:content';
import cats from './data/categories.json';
import site from './data/site.json';
import { absUrl, isPublished } from './utils';

/** همه راهنماهای منتشرشده (بدون پیش‌نویس) با قالب ساده برای API */
export async function publicGuides() {
  const all = (await getCollection('guides', (g) => isPublished(g))).sort((a, b) => a.data.code.localeCompare(b.data.code));
  return all.map((g) => ({
    id: g.id,
    code: g.data.code,
    title: g.data.title,
    description: g.data.description ?? '',
    category: g.data.category,
    portal: g.data.portal ?? '',
    difficulty: g.data.difficulty ?? '',
    status: g.data.status,
    quality: g.data.quality,
    hasVideo: !!g.data.video,
    stepImages: g.data.steps.filter((x) => x.image).length,
    related: g.data.related,
    url: absUrl(`/guides/${g.id}/`),
    api: absUrl(`/api/guides/${g.id}.json`),
    body: g.body ?? '',
  }));
}

export const catList = cats;
export const siteInfo = site;
export const json = (data: unknown) =>
  new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' } });
