#!/usr/bin/env node
// بررسی سئو روی خروجی build: node scripts/seo-check.mjs  (اول npm run build)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
if (!fs.existsSync(dist)) { console.log('اول npm run build بزنید.'); process.exit(1); }
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') && files.push(p); } })(dist);

const titles = new Map(), descs = new Map();
let problems = 0;
const bad = (f, m) => { problems++; console.log(`❌ ${path.relative(dist, f)}: ${m}`); };
for (const f of files) {
  if (f.split(path.sep).includes('tool-apps')) continue; // فایل‌های خود ابزارها صفحه‌ی سایت نیستند
  if (f.endsWith('404.html')) continue;
  const $ = cheerio.load(fs.readFileSync(f, 'utf8'));
  const t = $('title').text().trim(), d = $('meta[name=description]').attr('content') || '';
  if (!t) bad(f, 'بدون title'); else if (t.length > 80) bad(f, `title بلند (${t.length})`);
  if (!d) bad(f, 'بدون description'); else if (d.length < 40) bad(f, `description کوتاه (${d.length})`); else if (d.length > 220) bad(f, `description بلند (${d.length})`);
  if (!$('link[rel=canonical]').attr('href')) bad(f, 'بدون canonical');
  if ($('h1').length !== 1) bad(f, `تعداد h1 = ${$('h1').length}`);
  if (!$('meta[property="og:image"]').attr('content')) bad(f, 'بدون og:image');
  $('img').each((_, im) => { if ($(im).attr('alt') === undefined) bad(f, 'تصویر بدون alt'); });
  const types = $('script[type="application/ld+json"]').map((_, s) => { try { return JSON.parse($(s).html())['@type']; } catch { bad(f, 'JSON-LD خراب'); return null; } }).get();
  if (types.filter((x) => x === 'LocalBusiness').length > 1) bad(f, 'LocalBusiness تکراری');
  (titles.get(t) || titles.set(t, []).get(t)).push(f); (descs.get(d) || descs.set(d, []).get(d)).push(f);
}
for (const [k, v] of titles) if (k && v.length > 1) bad(v[0], `title تکراری در ${v.length} صفحه: ${k.slice(0, 40)}`);
for (const [k, v] of descs) if (k && v.length > 1) bad(v[0], `description تکراری در ${v.length} صفحه`);
for (const f of ['robots.txt', 'llms.txt', 'llms-full.txt', 'sitemap-index.xml', 'og.png']) if (!fs.existsSync(path.join(dist, f))) bad(path.join(dist, f), 'فایل وجود ندارد');
console.log(`\n${files.length} صفحه بررسی شد: ${problems} مشکل`);
process.exit(problems ? 1 : 0);
