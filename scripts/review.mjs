#!/usr/bin/env node
// بازبینی کامل سایت: npm run build && npm run review   (برای گزارش Markdown: npm run review -- --md)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(ROOT, 'dist');
const GUIDES = path.join(ROOT, 'src/content/guides');
if (!fs.existsSync(dist)) { console.log('اول npm run build بزنید.'); process.exit(1); }

const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/site.json'), 'utf8'));
const cats = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/categories.json'), 'utf8'));
const custom = (process.env.CUSTOM_DOMAIN ?? site.domain.customDomain ?? '').trim();
const base = custom ? '/' : `/${site.domain.repo}/`;

const err = [], warn = [], todo = [];
const E = (w, m) => err.push(`${w}: ${m}`);
const W = (w, m) => warn.push(`${w}: ${m}`);

// ---------- ۱) صفحه‌های HTML: لینک، تصویر، دسترسی‌پذیری ----------
const htmls = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') && htmls.push(p); } })(dist);

const exists = (rel) => {
  const p = path.join(dist, rel);
  return fs.existsSync(p) && (fs.statSync(p).isFile() || fs.existsSync(path.join(p, 'index.html')));
};
const idsOf = new Map();
const idsFor = (f) => idsOf.get(f) ?? idsOf.set(f, new Set(cheerio.load(fs.readFileSync(f, 'utf8'))('[id]').map((_, e) => e.attribs.id).get())).get(f);

let linkCount = 0;
for (const f of htmls) {
  const where = path.relative(dist, f);
  const $ = cheerio.load(fs.readFileSync(f, 'utf8'));
  const check = (ref, kind) => {
    if (!ref || /^(https?:|mailto:|tel:|data:|blob:|javascript:|\/\/)/.test(ref)) return;
    linkCount++;
    const [pathPart, hash] = ref.split('#');
    const clean = pathPart.split('?')[0];
    let target = f;
    if (clean) {
      let rel = clean.startsWith('/') ? clean : path.posix.join('/' + path.dirname(where).replace(/\\/g, '/') + '/', clean);
      if (!rel.startsWith(base)) return E(where, `${kind} بیرون از base: ${ref}`);
      rel = decodeURIComponent(rel.slice(base.length));
      if (!exists(rel)) return E(where, `${kind} شکسته: ${ref}`);
      const p = path.join(dist, rel);
      target = fs.statSync(p).isDirectory() ? path.join(p, 'index.html') : p;
    }
    if (hash && target.endsWith('.html') && !idsFor(target).has(decodeURIComponent(hash))) W(where, `لینک به بخش ناموجود: ${ref}`);
  };
  $('a[href]').each((_, e) => {
    check(e.attribs.href, 'لینک');
    if (!$(e).text().trim() && !$(e).attr('aria-label') && !$(e).find('img[alt]').length && !$(e).find('svg').length) W(where, `لینک بدون متن: ${e.attribs.href}`);
    if (/^http:\/\//.test(e.attribs.href)) W(where, `لینک ناامن http: ${e.attribs.href}`);
  });
  $('img[src]').each((_, e) => {
    check(e.attribs.src, 'تصویر');
    if (!(e.attribs.alt || '').trim()) W(where, `تصویر با alt خالی: ${e.attribs.src.slice(-40)}`);
  });
  $('link[href]').each((_, e) => check(e.attribs.href, 'link'));
  $('script[src]').each((_, e) => check(e.attribs.src, 'script'));
  if (!$('html').attr('lang') || $('html').attr('dir') !== 'rtl') E(where, 'lang/dir صفحه درست نیست');
  $('button').each((_, e) => { if (!$(e).text().trim() && !$(e).attr('aria-label')) W(where, 'دکمه بدون نام'); });
  $('input').each((_, e) => {
    const id = e.attribs.id;
    if (e.attribs.type !== 'hidden' && !(e.attribs.type === 'checkbox' && e.attribs.disabled !== undefined) && !e.attribs['aria-label'] && !(id && $(`label[for="${id}"]`).length)) W(where, `input بدون label: #${id ?? '?'}`);
  });
  const body = $('main').text();
  if (/:::|!!!|\{\s*\.md-|<div class="grid cards"|undefined|\[object Object\]/.test(body)) E(where, 'بقایای سینتکس خام یا undefined در متن صفحه');
  if (/[0-9۰-۹][0-9۰-۹,٬،.]*\s*(تومان|ریال|هزار تومان)/.test(body)) W(where, 'به نظر قیمت دارد (قانون: بدون قیمت)');
}

// ---------- ۲) محتوای راهنماها ----------
const guides = [];
for (const cat of fs.readdirSync(GUIDES)) {
  const cd = path.join(GUIDES, cat);
  if (!fs.statSync(cd).isDirectory()) continue;
  for (const code of fs.readdirSync(cd)) {
    const fp = path.join(cd, code, 'index.md');
    if (!fs.existsSync(fp)) continue;
    const raw = fs.readFileSync(fp, 'utf8');
    const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    const fm = {};
    if (m) for (const l of m[1].split('\n')) { const kv = l.match(/^([A-Za-z]+):\s*(.*)$/); if (kv) fm[kv[1]] = kv[2].replace(/\s+#.*$/, '').replace(/^["']|["']$/g, ''); }
    guides.push({ cat, folder: code, fm, body: m ? m[2] : raw, fp: path.relative(ROOT, fp) });
  }
}
const codes = new Set(guides.map((g) => g.fm.code));
const seen = new Map();
const noCover = [], pending = [], manual = [], noSteps = [], drafts = [];
for (const g of guides) {
  const w = g.fp;
  if (g.fm.draft === 'true') { drafts.push(g.fm.code); continue; }
  if (g.fm.code?.toLowerCase() !== g.folder.toLowerCase()) W(w, `کد فرانت‌متر (${g.fm.code}) با نام پوشه (${g.folder}) فرق دارد`);
  if (g.fm.category !== g.cat) E(w, `دسته فرانت‌متر (${g.fm.category}) با پوشه (${g.cat}) فرق دارد`);
  if (!cats.some((c) => c.slug === g.fm.category)) E(w, 'دسته در categories.json نیست');
  if (seen.has(g.fm.code)) E(w, `کد تکراری با ${seen.get(g.fm.code)}`); else seen.set(g.fm.code, w);
  const rel = (g.fm.related || '').match(/[A-Z]{2,5}-\d{3}/g) || [];
  for (const r of rel) if (!codes.has(r)) W(w, `related به کد ناموجود: ${r}`);
  for (const r of g.body.matchAll(/\b([A-Z]{2,5}-\d{3})\b/g)) if (!codes.has(r[1])) W(w, `اشاره به کد ناموجود در متن: ${r[1]}`);
  const d = g.fm.description || '';
  if (d.length < 60) W(w, `description کوتاه (${d.length})`); if (d.length > 180) W(w, `description بلند (${d.length})`);
  if (g.body.replace(/\s+/g, '').length < 800) W(w, 'متن خیلی کوتاه است');
  if (!/^:{3,4}step\[|^\d+\.\s/m.test(g.body)) noSteps.push(g.fm.code);
  if (!g.fm.cover) noCover.push(g.fm.code);
  if (/نیاز به تایید ۱۴۰۵/.test(g.body)) pending.push(g.fm.code);
  if (/نیاز به تایید دستی/.test(g.body)) manual.push(g.fm.code);
  if (/https?:\/\/[^\s)]*\.(png|jpe?g|webp)/i.test(g.body)) W(w, 'تصویر از آدرس بیرونی (ممکن است از کار بیفتد)');
}

// ---------- گزارش ----------
const lines = [];
const out = (s = '') => { lines.push(s); console.log(s); };
out(`# گزارش بازبینی (${new Date().toISOString().slice(0, 10)})`);
out(`- ${htmls.length} صفحه HTML · ${linkCount} لینک/فایل داخلی بررسی شد · ${guides.length} راهنما (${drafts.length} پیش‌نویس)`);
out(`- ❌ خطا: ${err.length} · ⚠️ هشدار: ${warn.length}`);
if (err.length) { out('\n## ❌ خطاها'); err.slice(0, 80).forEach((x) => out('- ' + x)); if (err.length > 80) out(`- … و ${err.length - 80} مورد دیگر`); }
if (warn.length) { out('\n## ⚠️ هشدارها'); warn.slice(0, 60).forEach((x) => out('- ' + x)); if (warn.length > 60) out(`- … و ${warn.length - 60} مورد دیگر`); }
out('\n## 📋 کارهای باز (تصمیم‌ها و محتوا)');
out(`- بدون تصویر شاخص: ${noCover.length} از ${guides.length - drafts.length} راهنما`);
out(`- هشدار «نیاز به تایید ۱۴۰۵»: ${pending.length} راهنما → ${pending.join(', ') || '—'}`);
out(`- هشدار «نیاز به تایید دستی» (از MkDocs): ${manual.length} راهنما — فهرست کامل با: grep -rl "نیاز به تایید دستی" src/content`);
out(`- بدون مراحل شماره‌دار/step: ${noSteps.length} → ${noSteps.join(', ') || '—'}`);
out(`- پیش‌نویس‌ها: ${drafts.join(', ') || '—'}`);
const off = site.contact.messengers.filter((m) => !m.enabled).map((m) => m.label);
out(`- پیام‌رسان‌های غیرفعال (منتظر تایید شما): ${off.join('، ') || '—'}`);
if (process.argv.includes('--md')) { fs.writeFileSync(path.join(ROOT, 'docs/review-report.md'), lines.join('\n') + '\n'); console.log('\nگزارش در docs/review-report.md ذخیره شد.'); }
process.exit(err.length ? 1 : 0);
