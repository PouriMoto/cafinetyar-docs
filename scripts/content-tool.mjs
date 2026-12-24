#!/usr/bin/env node
// ابزار محتوا برای انسان و ایجنت‌ها:
//   node scripts/content-tool.mjs validate                 ← بررسی همه راهنماها
//   node scripts/content-tool.mjs tone [--list]            ← پیشرفت بازنویسی کاربرمحور
//   node scripts/content-tool.mjs ingest <فایل.md> [--publish] [--force]
//   node scripts/content-tool.mjs steps <کد>                ← مرحله‌های شماره‌دار یک راهنما (برای steps در فرانت‌مَتر)
//   node scripts/content-tool.mjs quality [--list]          ← شمار 🟢🟡🔴 ؛ quality set <کد> <verified-visual|verified-text|draft>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stepsOf } from '../src/lib-steps.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GUIDES = path.join(ROOT, 'src/content/guides');
const cats = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/categories.json'), 'utf8')).map((c) => c.slug);
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const [cmd, file, third, fourth] = args.filter((a) => !a.startsWith('--'));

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
  // --- نشست ۹: کاربرمحور بودن و AEO (فقط هشدار) ---
  if (/اپراتور کافینت|از مشتری بپرس|به مشتری تحویل|هزینه خدمت کافینت|تعرفه داخلی/.test(body)) warns.push(`${where}: لحن اپراتورمحور دارد (باید کاربرمحور بازنویسی شود)`);
  if (fm.quickAnswer && fm.quickAnswer.length > 320) warns.push(`${where}: quickAnswer بلندتر از ۳۲۰ نویسه است`);
  if (fm.delivery && !['remote', 'both', 'bandarabbas'].includes(fm.delivery)) warns.push(`${where}: delivery باید remote یا both یا bandarabbas باشد`);
  if (/حضوری/.test(body) && /(تهران|شیراز|اصفهان|مشهد|تبریز|کرج|اهواز|قم|رشت)/.test(body) && /(خدمات|دفتر|شعبه)\s*(ما|حضوری)/.test(body)) warns.push(`${where}: ممکن است شهر دیگری برای خدمات حضوری ذکر شده باشد؛ فقط بندرعباس مجاز است`);
  if (fm.description && fm.description.length > 200) warns.push(`${where}: description بلندتر از ۲۰۰ نویسه است`);
  return { errs, warns };
}


// ---------- نشست ۱۹A: steps / video / quality ----------
const QUALITIES = ['verified-visual', 'verified-text', 'draft'];
const QEMOJI = { 'verified-visual': '🟢', 'verified-text': '🟡', draft: '🔴' };
const fmText = (raw) => raw.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
function topBlock(fm, key) {
  const lines = fm.split('\n');
  const i = lines.findIndex((l) => l.startsWith(key + ':'));
  if (i < 0) return null;
  const body = [];
  for (let j = i + 1; j < lines.length; j++) { if (/^\S/.test(lines[j])) break; body.push(lines[j]); }
  return body;
}
const unq = (v) => v.replace(/\s+#.*$/, '').replace(/^["']|["']$/g, '');
function parseSteps(fm) {
  const items = []; let cur = null;
  for (const l of topBlock(fm, 'steps') ?? []) {
    const m = l.match(/^\s*-\s+n:\s*(\d+)/);
    if (m) { cur = { n: +m[1] }; items.push(cur); continue; }
    const kv = cur && l.match(/^\s+(image|imageUrl|alt|text|type):\s*(.*)$/);
    if (!kv) continue;
    const v = unq(kv[2]);
    if (kv[1] === 'text' || kv[1] === 'type') { cur.hint ??= {}; cur.hint[kv[1]] = v; } else cur[kv[1]] = v;
  }
  return items;
}
function parseVideo(fm) {
  const b = topBlock(fm, 'video'); if (!b) return null;
  const v = {};
  for (const l of b) { const kv = l.match(/^\s+(provider|id|src|title|uploaded|poster|duration):\s*(.*)$/); if (kv) v[kv[1]] = unq(kv[2]); }
  return v;
}
function checkMedia(raw, body, where, dir) {
  const errs = [], warns = [], fm = fmText(raw);
  const steps = parseSteps(fm), count = stepsOf(body).length, seen = new Set();
  for (const st of steps) {
    if (seen.has(st.n)) errs.push(`${where}: steps — شماره ${st.n} دوبار آمده`);
    seen.add(st.n);
    if (st.n > count) errs.push(`${where}: steps — مرحله ${st.n} وجود ندارد (متن فقط ${count} مرحله دارد؛ فهرست: npm run steps -- ${where.split('/').pop()})`);
    if (st.imageUrl) {
      if (!/^https:\/\/\S+$/.test(st.imageUrl)) errs.push(`${where}: steps — لینک عکس مرحله ${st.n} باید با https:// شروع شود`);
      if (!st.alt || st.alt.length < 3) errs.push(`${where}: steps — مرحله ${st.n} عکس (لینک) دارد ولی alt (توضیح عکس) ندارد`);
    }
    if (st.image) {
      if (!st.alt || st.alt.length < 3) errs.push(`${where}: steps — مرحله ${st.n} عکس دارد ولی alt (توضیح عکس) ندارد`);
      if (!fs.existsSync(path.resolve(dir, st.image))) errs.push(`${where}: steps — فایل عکس مرحله ${st.n} پیدا نشد: ${st.image}`);
    }
    if (st.hint) {
      if (!['tip', 'danger'].includes(st.hint.type)) errs.push(`${where}: steps — نوع نکته مرحله ${st.n} باید tip یا danger باشد`);
      if (!st.hint.text || st.hint.text.length < 3) errs.push(`${where}: steps — متن نکته مرحله ${st.n} خالی است`);
    }
    if (!st.image && !st.imageUrl && !st.hint) warns.push(`${where}: steps — مرحله ${st.n} نه عکس دارد نه نکته (حذفش کنید)`);
  }
  const v = parseVideo(fm);
  if (v) {
    if (!['aparat', 'mp4'].includes(v.provider)) errs.push(`${where}: video — provider باید aparat یا mp4 باشد`);
    if (v.provider === 'aparat' && !/^[A-Za-z0-9]{3,16}$/.test(v.id || '')) errs.push(`${where}: video — id آپارات درست نیست (بخش آخر آدرس aparat.com/v/…)`);
    if (v.provider === 'mp4' && !v.src) errs.push(`${where}: video — برای mp4 فیلد src لازم است`);
    if (!v.title) errs.push(`${where}: video — title لازم است`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.uploaded || '')) errs.push(`${where}: video — uploaded باید تاریخ میلادی مثل 2026-12-20 باشد`);
    if (v.poster && !fs.existsSync(path.resolve(dir, v.poster))) errs.push(`${where}: video — فایل پوستر پیدا نشد: ${v.poster}`);
    if (!v.poster) warns.push(`${where}: video — بدون پوستر، اطلاعات ساختاریافته VideoObject (سئو) ساخته نمی‌شود`);
  }
  const q = unq((fm.match(/^quality:\s*(.*)$/m) || [, ''])[1]);
  if (q && !QUALITIES.includes(q)) errs.push(`${where}: quality باید یکی از ${QUALITIES.join(' | ')} باشد`);
  if (q === 'verified-visual') {
    const imgs = steps.filter((x) => x.image || x.imageUrl).length;
    if (!imgs) errs.push(`${where}: وضعیت 🟢 است ولی هیچ مرحله‌ای عکس ندارد`);
    else if (imgs < count) warns.push(`${where}: وضعیت 🟢 است ولی فقط ${imgs} از ${count} مرحله عکس دارد`);
  }
  if ((q === 'verified-visual' || q === 'verified-text') && !/^official:\s*\S/m.test(fm)) warns.push(`${where}: تاییدشده است ولی منبع رسمی (official) ثبت نشده`);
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
    const mr = checkMedia(fs.readFileSync(g.f, 'utf8'), p.body, where, path.dirname(g.f));
    r.errs.push(...mr.errs); r.warns.push(...mr.warns);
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
} else if (cmd === 'tone') {
  // وضعیت هر راهنما: full = ساختار جدید + متن بدون لحن اپراتوری ؛ structure = ساختار جدید ولی متن مرحله‌ها هنوز اپراتوری ؛ old = قدیمی
  if (flags.has('--index')) {   // فهرست «کد — عنوان» برای چسباندن در پرامپت (لینک داخلی)
    for (const g of allGuides()) { const p0 = parse(fs.readFileSync(g.f, 'utf8')); console.log(`${g.code} — ${(p0?.fm.title || '').split('؛')[0]}`); }
    process.exit(0);
  }
  const OP = /اپراتور کافینت|از مشتری بپرس|به مشتری|هزینه خدمت کافینت|تعرفه داخلی|مشتری|کافینت/g;
  const gs = allGuides(); const codes = new Set(gs.map((g) => g.code));
  const inbound = new Map([...codes].map((c) => [c, 0]));
  const rows = [];
  for (const g of gs) {
    const raw = fs.readFileSync(g.f, 'utf8'); const p = parse(raw); if (!p) continue;
    const hasQA = !!p.fm.quickAnswer;
    let faqN = (raw.match(/^\s+- q:/gm) || []).length;
    const inline = raw.match(/^faq:[ \t]*(\[.*\])[ \t\r]*$/m); // قالبی که داشبورد ذخیره می‌کند
    if (inline) { try { faqN = JSON.parse(inline[1]).length; } catch { /* همان شمارش خطی */ } }
    const opN = (p.body.replace(/کافی[\u200c ]?نت[\u200c ]?یار/g, '').match(OP) || []).length;
    const deliv = p.fm.delivery || '';
    const links = new Set([...(p.body.matchAll(/\]\(\.\.\/([A-Z]{2,5}-\d{3})\)/g))].map((m) => m[1]));
    const rel = (raw.match(/^related:\s*\[(.*?)\]/m)?.[1] || '').split(',').map((x) => x.trim().replace(/["']/g, '')).filter(Boolean);
    for (const c of new Set([...links, ...rel])) if (inbound.has(c) && c !== g.code) inbound.set(c, inbound.get(c) + 1);
    const state = hasQA && faqN >= 3 && deliv ? (opN === 0 ? 'full' : 'structure') : 'old';
    rows.push({ code: g.code, prio: p.fm.priority || '-', state, opN, faqN, deliv, hasQA });
  }
  const c = (s2) => rows.filter((r) => r.state === s2).length;
  console.log(`✅ کامل (ساختار + لحن کاربرمحور): ${c('full')}  ·  🟡 ساختار جدید، متن مرحله‌ها هنوز اپراتوری: ${c('structure')}  ·  ⏳ قدیمی: ${c('old')}  ·  جمع: ${rows.length}`);
  console.log(`حضوری(بندرعباس): ${rows.filter((r) => r.deliv === 'bandarabbas').length} · هر دو: ${rows.filter((r) => r.deliv === 'both').length} · غیرحضوری(آنلاین): ${rows.filter((r) => r.deliv === 'remote').length}`);
  if (flags.has('--links')) {
    const orphans = [...inbound].filter(([, n]) => n === 0).map(([k]) => k);
    console.log(`\nلینک داخلی: ${orphans.length} مقاله بدون لینک ورودی دستی (لینک خودکار «خدمات بیشتر در دسته» جداگانه به همه می‌رسد):`);
    for (const o of orphans) console.log('  ' + o);
  }
  if (flags.has('--list')) {
    const order = { A: 0, B: 1, C: 2 };
    const todo = rows.filter((r) => r.state !== 'full').sort((a2, b2) => (order[a2.prio] ?? 3) - (order[b2.prio] ?? 3) || a2.code.localeCompare(b2.code));
    console.log('\nنوبت بازنویسی کامل متن (اولویت A اول):');
    for (const r of todo) console.log(`  ${r.prio}  ${r.code}  [${r.state === 'old' ? 'قدیمی' : 'لحن اپراتوری ×' + r.opN}]`);
  } else console.log('فهرست مانده‌ها: npm run tone -- --list   ·   گزارش لینک‌ها: npm run tone -- --links');
} else if (cmd === 'steps') {
  const g = allGuides().find((x) => x.code.toLowerCase() === String(file || '').toLowerCase());
  if (!g) { console.log('کد راهنما را بدهید؛ مثل: npm run steps -- CORE-029'); process.exit(1); }
  const raw = fs.readFileSync(g.f, 'utf8'); const p = parse(raw);
  const list = stepsOf(p.body); const have = new Map(parseSteps(fmText(raw)).map((x) => [x.n, x]));
  console.log(`${g.code} — ${(p.fm.title || '').split('؛')[0]}\nشماره n برای steps در فرانت‌مَتر:\n`);
  list.forEach((t, i) => { const h = have.get(i + 1); console.log(`  ${String(i + 1).padStart(2)}. ${t}${h?.image ? '  📷' : ''}${h?.hint ? (h.hint.type === 'danger' ? '  ⚠️' : '  💡') : ''}`); });
  if (!list.length) console.log('  (هیچ مرحله‌ای زیر سرفصل «مراحل» پیدا نشد)');
} else if (cmd === 'quality') {
  const rows = allGuides().map((g) => { const raw = fs.readFileSync(g.f, 'utf8'); const q = unq((fmText(raw).match(/^quality:\s*(.*)$/m) || [, 'draft'])[1]) || 'draft'; return { code: g.code, q }; });
  if (file === 'set') {
    const code = String(third || '').toUpperCase(); const val = fourth;
    const g = allGuides().find((x) => x.code === code);
    if (!g || !QUALITIES.includes(val)) { console.log(`استفاده: npm run quality -- set <کد> <${QUALITIES.join('|')}>`); process.exit(1); }
    let raw = fs.readFileSync(g.f, 'utf8');
    if (/^quality:.*$/m.test(fmText(raw))) raw = raw.replace(/^quality:.*$/m, `quality: "${val}"`);
    else raw = raw.replace(/\n---\n/, `\nquality: "${val}"\n---\n`);
    fs.writeFileSync(g.f, raw);
    console.log(`${QEMOJI[val]} ${code} ← ${val}`);
  } else {
    for (const k of QUALITIES) console.log(`${QEMOJI[k]} ${k}: ${rows.filter((r) => r.q === k).length}`);
    console.log(`جمع: ${rows.length}`);
    if (flags.has('--list')) for (const k of QUALITIES) { const c = rows.filter((r) => r.q === k).map((r) => r.code); if (c.length) console.log(`\n${QEMOJI[k]} ${k}:\n  ${c.join(' ')}`); }
    else console.log('فهرست کدها: npm run quality -- --list   ·   تغییر: npm run quality -- set TAX-011 verified-text');
  }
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
  console.log('دستورها: validate | tone [--list] | steps <کد> | quality [--list] | quality set <کد> <وضعیت> | ingest <فایل.md> [--publish] [--force]');
  process.exit(1);
}
