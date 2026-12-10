import { json, publicGuides, catList } from '../../lib-api';

export async function GET() {
  const g = await publicGuides();
  return json(catList.map((c) => ({ ...c, count: g.filter((x) => x.category === c.slug).length })));
}
