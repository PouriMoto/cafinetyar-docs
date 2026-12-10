import type { GetStaticPaths } from 'astro';
import { json, publicGuides } from '../../../lib-api';

export const getStaticPaths = (async () => {
  const g = await publicGuides();
  return g.map((x) => ({ params: { slug: x.id }, props: { guide: x } }));
}) satisfies GetStaticPaths;

export async function GET({ props }: { props: { guide: Awaited<ReturnType<typeof publicGuides>>[number] } }) {
  return json(props.guide);
}
