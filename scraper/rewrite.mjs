#!/usr/bin/env node
// بازنویسی خودکار با Claude API (اختیاری). کلید: ANTHROPIC_API_KEY در فایل .env یا متغیر محیطی.
//   node scraper/rewrite.mjs scraped/cafeneti/xxx.json --category tax --code TAX-022
//   --dry-run فقط اندازه پرامپت را نشان می‌دهد و چیزی نمی‌فرستد.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, DRAFTS, parseArgs, readJson } from './lib.mjs';

// خواندن .env ساده (بدون وابستگی)
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  for (const l of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const args = parseArgs(process.argv.slice(2));
const file = args._[0];
if (!file || !args.category || !args.code) {
  console.log('استفاده: node scraper/rewrite.mjs <فایل json> --category <slug> --code <کد> [--dry-run]');
  process.exit(1);
}
const d = readJson(path.resolve(file));
const cats = readJson(path.join(ROOT, 'src/data/categories.json'));
if (!cats.some((c) => c.slug === args.category)) { console.log('دسته نامعتبر. گزینه‌ها: ' + cats.map((c) => c.slug).join(', ')); process.exit(1); }

const system = `تو نویسنده محتوای سایت «کافی نت یار» هستی. از روی یادداشت‌های ساختاری یک مقاله منبع، یک راهنمای کاملاً اصیل و با کلمات خودت بنویس.
قواعد: فارسی روان؛ هیچ جمله‌ای از منبع کپی نشود؛ هیچ قیمت یا تعرفه‌ای ننویس؛ اطلاعات سال ۱۴۰۵؛ مخاطب «اپراتور کافی‌نت» که گام‌به‌گام کار را برای مشتری انجام می‌دهد؛ اگر از چیزی مطمئن نیستی بنویس «نیاز به تایید دستی».
فقط یک فایل Markdown برگردان با این ساختار: فرانت‌متر YAML (title, description حداکثر ۱۶۰ نویسه, category, code, portal, difficulty, status: "Draft", draft: true)، سپس
:::summary[خلاصه سریع] ... :::
## مدارک لازم (با - [ ] )
## مراحل انجام کار (لیست شماره‌دار)
## نکات و خطاهای رایج
## منابع (فقط نام سامانه رسمی)
Callout با ::: نوع[عنوان] ... ::: (نوع‌ها: info warning danger tip note success summary result).`;

const notes = {
  title: d.title, headings: d.headings.filter((h) => h.level <= 3).map((h) => h.text),
  steps: (d.steps.sort((a, b) => b.items.length - a.items.length)[0] || { items: [] }).items,
  faq: d.faq, portals: d.portals,
};
const user = `category: ${args.category}\ncode: ${args.code}\n\nیادداشت‌های ساختاری منبع (متن کامل عمداً داده نشده):\n${JSON.stringify(notes, null, 2)}`;

if (args['dry-run']) {
  console.log(`🧪 dry-run: پرامپت ${(system + user).length} نویسه است. چیزی ارسال نشد.\n`);
  console.log(user.slice(0, 600));
  process.exit(0);
}
if (!process.env.ANTHROPIC_API_KEY) {
  console.log('❌ ANTHROPIC_API_KEY پیدا نشد. فایل .env بسازید: ANTHROPIC_API_KEY=sk-ant-...');
  process.exit(1);
}
const base = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
const res = await fetch(base + '/v1/messages', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
  body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: 4000, system, messages: [{ role: 'user', content: user }] }),
});
if (!res.ok) { console.log('❌ خطای API', res.status, await res.text()); process.exit(1); }
const json = await res.json();
const md = json.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').replace(/^```(?:markdown|md)?\n|\n```$/g, '');
const out = path.join(DRAFTS, 'rewritten', `${args.code}.md`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, md + '\n');
console.log(`✅ پیش‌نویس بازنویسی‌شده: ${path.relative(ROOT, out)}\nبررسی دستی کنید، سپس: npm run content -- ingest ${path.relative(ROOT, out)}`);
