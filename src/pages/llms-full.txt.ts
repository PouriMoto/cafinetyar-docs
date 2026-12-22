import { publishedGuides, cats, site, absUrl, text, cleanMd } from '../lib-seo';

export async function GET() {
  const g = await publishedGuides();
  const title = Object.fromEntries(cats.map((c) => [c.slug, c.title]));
  const parts = [`# ${site.name} — متن کامل راهنماها (${site.year})`, '', `> ${site.description}`, ''];
  for (const x of g) {
    parts.push('---', '', `# ${x.data.title}`, '',
      `- کد: ${x.data.code}`, `- دسته: ${title[x.data.category] ?? x.data.category}`,
      ...(x.data.portal ? [`- سامانه: ${x.data.portal}`] : []), `- آدرس: ${absUrl(`/guides/${x.id}/`)}`, '', ...(x.data.quickAnswer ? [`**پاسخ کوتاه:** ${x.data.quickAnswer}`, ''] : []), cleanMd(x.body), '',
      ...(x.data.faq.length ? ['## سؤال‌های متداول', '', ...x.data.faq.flatMap((f) => [`**${f.q}**`, f.a, ''])] : []));
  }
  return text(parts.join('\n'));
}
