import { features } from '../features';
import { publishedGuides, cats, site, absUrl, text } from '../lib-seo';

export async function GET() {
  const g = await publishedGuides();
  const lines = [
    `# ${site.name}`,
    '',
    `> ${site.description}`,
    '',
    `راهنمای گام‌به‌گام خدمات دولتی، بانکی، بیمه، مالیات، قضایی و آموزشی (سال ${site.year}). قیمت خدمات در سایت نیست. ${site.service.remoteLine}؛ ${site.service.inPersonLine}. تماس: ${site.contact.phoneDisplay} (@${site.contact.handle}).`,
    '',
    '## خدمات حضوری و آدرس (سئوی محلی)',
    `- آدرس: ${site.location.city}، ${site.location.address}`,
    `- تلفن همراه: ${site.contact.phoneDisplay} · تلفن ثابت: ${site.contact.landlineDisplay}`,
    `- ${site.service.inPersonLine}؛ ${site.service.remoteLine}؛ ${site.service.delivery.line}`,
    `- [صفحه خدمات حضوری بندرعباس](${absUrl('/bandarabbas/')})`,
    ...(features.laws ? [`- [قوانین کاربردی (کدگذاری‌شده LAW-...)](${absUrl('/laws/')})`] : []),
    ...(features.articles ? [`- [مقاله‌های آموزشی](${absUrl('/articles/')})`] : []),
    `- [کافی‌نت بندرعباس](${absUrl('/cafinet-bandarabbas/')})`,
    '',
    '## منابع ماشین‌خوان',
    `- [متن کامل همه راهنماها](${absUrl('/llms-full.txt')}): همه راهنماها در یک فایل Markdown`,
    `- [API فهرست راهنماها](${absUrl('/api/guides.json')}): JSON فقط‌خواندنی`,
    `- [API معرفی](${absUrl('/api/index.json')})`,
    `- [نقشه سایت](${absUrl('/sitemap-index.xml')})`,
    '',
  ];
  for (const c of cats) {
    const items = g.filter((x) => x.data.category === c.slug);
    if (!items.length) continue;
    lines.push(`## ${c.title}`, '');
    for (const x of items) lines.push(`- [${x.data.title}](${absUrl(`/guides/${x.id}/`)}): ${(x.data.description ?? '').replace(/\s+/g, ' ').slice(0, 140)}`);
    lines.push('');
  }
  return text(lines.join('\n'));
}
