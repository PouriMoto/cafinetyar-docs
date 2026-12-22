import fs from 'node:fs';
import { url } from './utils';
import imgs from './data/hub-images.json';
/** تصویر هاب: اگر webp/jpg/png در public/images/hubs باشد همان، وگرنه SVG موقت. */
export function hubImage(key: string): { src: string; alt: string } {
  const ext = ['webp', 'jpg', 'jpeg', 'png', 'svg'].find((e) => fs.existsSync(`public/images/hubs/${key}.${e}`)) ?? 'svg';
  return { src: url(`/images/hubs/${key}.${ext}`), alt: (imgs as Record<string, { alt: string }>)[key]?.alt ?? '' };
}
