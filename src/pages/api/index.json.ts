import { json, publicGuides, catList, siteInfo } from '../../lib-api';
import { absUrl } from '../../utils';

export async function GET() {
  const g = await publicGuides();
  return json({
    name: siteInfo.name,
    description: 'API ایستا و فقط‌خواندنی کافی نت یار (JSON). نیازی به کلید ندارد.',
    year: siteInfo.year,
    counts: { guides: g.length, categories: catList.length },
    endpoints: {
      categories: absUrl('/api/categories.json'),
      guides: absUrl('/api/guides.json'),
      guide: absUrl('/api/guides/{category}/{code}.json'),
      search_index: absUrl('/api/search.json'),
    },
    notes: ['قیمت خدمات در سایت نیست.', 'بدنه راهنما Markdown است (فیلد body).', 'نوشتن/افزودن محتوا از طریق مخزن گیت‌هاب است؛ docs/AGENT-API.md را ببینید.'],
  });
}
