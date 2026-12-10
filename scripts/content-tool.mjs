#!/usr/bin/env node
// ابزار محتوا برای انسان و ایجنت‌ها:
//   node scripts/content-tool.mjs validate                 ← بررسی همه راهنماها
//   node scripts/content-tool.mjs ingest <فایل.md> [--publish] [--force]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GUIDES = path.join(ROOT, 'src/content/guides');
const cats = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/categories.json'), 'utf8')).map((c) => c.slug);
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const [cmd, file] = args.filter((a) => !a.startsWith('--'));

function parse(md) {
  const m = md.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return null;
  const fm = {};
  for (const l of m[1].split('\n')) {
    const kv = l.match(/^([A-Za-z]+):\s*(.*)$/);
    if (kv) fm[kv[1]] = kv[2].replace(/\s+#.*$/, '').replace(/^["']|["']$/g, '');
  }
  return { fm, body: m[2] };
}

function check(fm, body, where) {
  const errs = [], warns = [];
  for (const k of ['title', 'category', 'code']) if (!fm[k]) errs.push(`${where}: فیلد «${k}» خالی است`);
  if (fm.category && !cats.includes(fm.category)) errs.push(`${where}: دسته «${fm.category}» در categories.json نیست`);
  if (fm.code && !/^[A-Z]{2,5}-\d{3}$/.test(fm.code)) errs.push(`${where}: قالب کد باید مثل TAX-022 باشد`);
  if (/[0-9۰-۹][0-9۰-۹,٬،.]*\s*(تومان|ریال|هزار تومان|میلیون)/.test(body)) warns.push(`${where}: به نظر قیمت دارد (قانون: بدون قیمت)`);
  if (!/^## /m.test(body)) warns.push(`${where}: هیچ سرفصل ## ندارد`);
  if (fm.description && fm.description.length > 200) warns.push(`${where}: description بلندتر از ۲۰۰ نویسه است`);
  return { errs, warns };
}

function allGuides() {
  const out = [];
  for (const cat of fs.readdirSync(GUIDES)) {
    const cd = path.join(GUIDES, cat);
    if (!fs.statSync(cd).isDirectory()) continue;
    for (const code of fs.readdirSync(cd)) {
      const f = path.join(cd, code, 'index.md');
      if (fs.existsSync(f)) out.push({ cat, code, f });
    }
  }
  return out;
}

if (cmd === 'validate') {
  const seen = new Map();
  let errs = 0, warns = 0;
  for (const g of allGuides()) {
    const p = parse(fs.readFileSync(g.f, 'utf8'));
    const where = `${g.cat}/${g.code}`;
    if (!p) { console.log(`❌ ${where}: فرانت‌متر ندارد`); errs++; continue; }
    const r = check(p.fm, p.body, where);
    if (p.fm.category !== g.cat) r.errs.push(`${where}: پوشه (${g.cat}) با category (${p.fm.category}) نمی‌خواند`);
    if (p.fm.code !== g.code) r.errs.push(`${where}: نام پوشه با code (${p.fm.code}) نمی‌خواند`);
    if (seen.has(p.fm.code)) r.errs.push(`${where}: کد تکراری با ${seen.get(p.fm.code)}`);
    seen.set(p.fm.code, where);
    r.errs.forEach((e) => console.log('❌ ' + e));
    if (flags.has('--warn')) r.warns.forEach((w) => console.log('⚠️  ' + w));
    errs += r.errs.length; warns += r.warns.length;
  }
  console.log(`\n${allGuides().length} راهنما بررسی شد: ${errs} خطا، ${warns} هشدار (برای دیدن هشدارها --warn بزنید)`);
  process.exit(errs ? 1 : 0);
} else if (cmd === 'ingest') {
  if (!file) { console.log('فایل .md را بدهید.'); process.exit(1); }
  const md = fs.readFileSync(path.resolve(file), 'utf8');
  const p = parse(md);
  if (!p) { console.log('❌ فرانت‌متر (--- ... ---) پیدا نشد'); process.exit(1); }
  const r = check(p.fm, p.body, path.basename(file));
  r.warns.forEach((w) => console.log('⚠️  ' + w));
  if (r.errs.length) { r.errs.forEach((e) => console.log('❌ ' + e)); process.exit(1); }
  const dest = path.join(GUIDES, p.fm.category, p.fm.code, 'index.md');
  if (fs.existsSync(dest) && !flags.has('--force')) { console.log(`❌ ${dest} از قبل هست. برای جایگزینی --force بزنید.`); process.exit(1); }
  let out = md;
  if (flags.has('--publish')) out = out.replace(/^draft:.*\n/m, '').replace(/^sourceUrl:.*\n/m, '').replace(/^sourceName:.*\n/m, '');
  else if (!/^draft:/m.test(out)) out = out.replace(/^---\n/, '---\ndraft: true\n');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, out);
  console.log(`✅ ذخیره شد: ${path.relative(ROOT, dest)} ${flags.has('--publish') ? '(منتشر می‌شود)' : '(پیش‌نویس؛ با --publish منتشر کنید)'}`);
} else {
  console.log('دستورها: validate | ingest <فایل.md> [--publish] [--force]');
  process.exit(1);
}
