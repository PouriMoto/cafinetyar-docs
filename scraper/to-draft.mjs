#!/usr/bin/env node
// تبدیل داده‌های اسکرپ‌شده به «پیش‌نویس طرح» برای بازنویسی (نه کپی متن!)
// خروجی: drafts/<منبع>/<نام>.md  شامل سرفصل‌ها، تعداد مراحل، سامانه‌ها و فهرست سؤال‌ها
import fs from 'node:fs';
import path from 'node:path';
import { SCRAPED, DRAFTS, parseArgs } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const name = args._[0];
if (!name) { console.log('استفاده: node scraper/to-draft.mjs <cafeneti|samanehha> [--limit N]'); process.exit(1); }
const dir = path.join(SCRAPED, name);
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_')).slice(0, args.limit ? +args.limit : undefined);
const q = (s) => JSON.stringify(s ?? '');
const short = (s, n = 70) => (s.length > n ? s.slice(0, n) + '…' : s);
let n = 0;
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const bestSteps = d.steps.sort((a, b) => b.items.length - a.items.length)[0];
  const body = [
    '---',
    `title: ${q(d.title)}`,
    'category: ""   # یکی از slugهای src/data/categories.json',
    'code: ""       # مثلا TAX-022',
    'draft: true',
    `sourceUrl: ${q(d.url)}`,
    `sourceName: ${q(name)}`,
    '---',
    '',
    '<!-- طرح برای بازنویسی. متن منبع کپی نشده؛ با کلمات خودمان بنویس، قیمت ننویس، اطلاعات ۱۴۰۵ را چک کن. -->',
    '',
    '## ساختار مقاله منبع',
    ...d.headings.filter((h) => h.level <= 3).map((h) => `${'  '.repeat(h.level - 2 < 0 ? 0 : h.level - 2)}- ${h.text}`),
    '',
    `## تعداد مراحل در منبع: ${bestSteps ? bestSteps.items.length : 'نامشخص'}`,
    ...(bestSteps ? bestSteps.items.map((s, i) => `${i + 1}. ${short(s)}`) : []),
    '',
    '## سامانه‌ها/سایت‌های ذکرشده',
    ...(d.portals.length ? d.portals.map((p) => `- ${p}`) : ['- (چیزی پیدا نشد)']),
    '',
    '## سؤال‌های متداول منبع',
    ...(d.faq.length ? d.faq.map((x) => `- ${x}`) : ['- (چیزی پیدا نشد)']),
    '',
    `## تصاویر منبع (فقط برای ایده؛ دانلود/استفاده نشود): ${d.images.length} عدد`,
    '',
  ].join('\n');
  const out = path.join(DRAFTS, name, f.replace(/\.json$/, '.md'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, body);
  n++;
}
console.log(`✅ ${n} پیش‌نویس طرح در drafts/${name}/ ساخته شد.`);
