import { json, publicGuides } from '../../lib-api';

// فهرست جستجوی کوچک: عنوان + توضیح + متن خلاصه‌شده (برای جستجوی سمت مرورگر در نشست ۷)
export async function GET() {
  const g = await publicGuides();
  return json(g.map((x) => ({
    id: x.id, code: x.code, t: x.title, d: x.description, c: x.category, u: x.url,
    x: x.body.replace(/[:#>*\[\]()`-]+/g, ' ').replace(/\s+/g, ' ').slice(0, 600),
  })));
}
