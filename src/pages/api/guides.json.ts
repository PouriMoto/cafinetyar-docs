import { json, publicGuides } from '../../lib-api';

// فهرست سبک (بدون متن کامل)
export async function GET() {
  const g = await publicGuides();
  return json(g.map(({ body, ...rest }) => rest));
}
