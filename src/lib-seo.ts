import { getCollection } from 'astro:content';
import cats from './data/categories.json';
import site from './data/site.json';
import { absUrl, isPublished, aparatEmbed } from './utils';

export const publishedGuides = async () =>
  (await getCollection('guides', (g) => isPublished(g))).sort((a, b) => a.data.code.localeCompare(b.data.code));

const plain = (s: string) => s.replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();

export { stepsOf } from './lib-steps.mjs';

/** Markdown تمیز برای llms-full.txt (callout ها ساده می‌شوند) */
export function cleanMd(body = ''): string {
  return body
    .replace(/^:{3,4}\w+\[(.*)\]\s*$/gm, '**$1**')
    .replace(/^:{3,4}\w*\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function howToLd(title: string, description: string, steps: string[], pageUrl: string) {
  if (steps.length < 2) return null;
  return {
    '@context': 'https://schema.org', '@type': 'HowTo', name: title, description, inLanguage: 'fa', mainEntityOfPage: pageUrl,
    step: steps.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, name: s.length > 90 ? s.slice(0, 87) + '…' : s, text: s })),
  };
}

export const text = (body: string) => new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
export { cats, site, absUrl };

/** VideoObject برای ویدیوی راهنما. گوگل پوستر (thumbnailUrl) می‌خواهد؛ بدون پوستر چیزی برنمی‌گرداند. */
export function videoLd(v: any, fallbackDesc: string, pageUrl: string, posterAbs?: string, mp4Abs?: string) {
  if (!v || !posterAbs) return null;
  const o: Record<string, unknown> = {
    '@context': 'https://schema.org', '@type': 'VideoObject', name: v.title, description: v.description ?? fallbackDesc,
    thumbnailUrl: [posterAbs], uploadDate: v.uploaded, inLanguage: 'fa', mainEntityOfPage: pageUrl,
  };
  if (v.duration) o.duration = v.duration;
  if (v.provider === 'aparat') o.embedUrl = aparatEmbed(v.id); else if (mp4Abs) o.contentUrl = mp4Abs;
  return o;
}

/** JSON-LD امن: «<» گریز داده می‌شود تا متنی مثل </script> از تگ بیرون نزند */
export const ld = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');
