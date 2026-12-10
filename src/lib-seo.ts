import { getCollection } from 'astro:content';
import cats from './data/categories.json';
import site from './data/site.json';
import { absUrl } from './utils';

export const publishedGuides = async () =>
  (await getCollection('guides', (g) => !g.data.draft)).sort((a, b) => a.data.code.localeCompare(b.data.code));

const plain = (s: string) => s.replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();

/** مراحل یک راهنما (برای HowTo): خط‌های شماره‌دار و بلوک‌های :::step زیر عنوان «مراحل» */
export function stepsOf(body = ''): string[] {
  const out: string[] = [];
  let inSteps = false;
  for (const line of body.split('\n')) {
    if (/^##\s/.test(line)) inSteps = /مراحل/.test(line);
    if (!inSteps) continue;
    const num = line.match(/^\d+\.\s+(.*)$/);
    const step = line.match(/^:{3,4}step\[(.*)\]\s*$/);
    if (num) out.push(plain(num[1]).slice(0, 160));
    else if (step) out.push(plain(step[1]));
  }
  return out;
}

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
