#!/usr/bin/env node
// استفاده:
//   node scraper/scrape.mjs discover cafeneti            ← فهرست آدرس‌ها از sitemap
//   node scraper/scrape.mjs fetch cafeneti --limit 20    ← دانلود و استخراج
//   node scraper/scrape.mjs one cafeneti https://...     ← فقط یک صفحه
//   گزینه‌ها: --force (دوباره‌گیری) --base http://localhost:8080 (برای تست)
import path from 'node:path';
import fs from 'node:fs';
import { SCRAPED, getSource, parseArgs, politeFetch, loadRobots, discoverUrls, filterUrls, slugFromUrl, writeJson, readJson } from './lib.mjs';
import { extract } from './extract.mjs';

const args = parseArgs(process.argv.slice(2));
const [cmd, name, oneUrl] = args._;
if (!cmd || !name) {
  console.log('استفاده: node scraper/scrape.mjs <discover|fetch|one> <cafeneti|samanehha> [آدرس] [--limit N] [--force]');
  process.exit(1);
}
const src = getSource(name, args.base);
const dir = path.join(SCRAPED, name);
const urlsFile = path.join(dir, '_urls.json');

async function discover() {
  console.log(`🔎 خواندن sitemap از ${src.baseUrl} ...`);
  const all = await discoverUrls(src);
  const urls = filterUrls(all, src).slice(0, src.maxDiscover);
  if (!urls.length) {
    console.log('❌ هیچ آدرسی پیدا نشد. ممکن است سایت sitemap نداشته باشد یا دسترسی از اینترنت شما بسته باشد.');
    console.log('   راه‌حل: آدرس‌ها را دستی در scraped/' + name + '/_urls.json بنویسید (آرایه‌ای از آدرس‌ها) یا از دستور «one» استفاده کنید.');
    process.exit(2);
  }
  writeJson(urlsFile, urls);
  console.log(`✅ ${urls.length} آدرس (از ${all.length}) ذخیره شد → ${path.relative(process.cwd(), urlsFile)}`);
  return urls;
}

async function scrapeOne(url, allowed, force) {
  const file = path.join(dir, slugFromUrl(url) + '.json');
  if (!force && fs.existsSync(file)) return { status: 'cached', file };
  if (!allowed(url)) return { status: 'blocked-by-robots' };
  const r = await politeFetch(url, src);
  if (!r.ok) return { status: `error ${r.status || r.error}` };
  const data = extract(r.text, url, src);
  if (data.wordCount < 80) return { status: 'too-short' };
  writeJson(file, { source: name, scrapedAt: new Date().toISOString(), ...data });
  return { status: 'saved', file, title: data.title };
}

const allowed = await loadRobots(src);

if (cmd === 'discover') await discover();
else if (cmd === 'one') {
  if (!oneUrl) { console.log('آدرس صفحه را بدهید.'); process.exit(1); }
  console.log(await scrapeOne(oneUrl, allowed, true));
} else if (cmd === 'fetch') {
  let urls = fs.existsSync(urlsFile) ? readJson(urlsFile) : await discover();
  if (args.limit) urls = urls.slice(0, +args.limit);
  const stats = {};
  let i = 0;
  for (const u of urls) {
    const r = await scrapeOne(u, allowed, !!args.force);
    stats[r.status] = (stats[r.status] || 0) + 1;
    console.log(`[${++i}/${urls.length}] ${r.status.padEnd(18)} ${r.title || u}`);
  }
  console.log('\nخلاصه:', stats);
} else {
  console.log('دستور ناشناخته: ' + cmd);
  process.exit(1);
}
