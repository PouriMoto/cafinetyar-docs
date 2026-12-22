// ساخت خودکار فهرست عکس‌گرفتن (tools/shots/targets.json) از خود راهنماها.
//   npm run targets            ← مرحله‌هایی که آدرس سامانه دارند را پیدا می‌کند و به targets.json اضافه می‌کند
//   npm run targets -- --dry   ← فقط گزارش می‌دهد، چیزی نمی‌نویسد
// قواعد: فقط مرحله‌های شماره‌دار «## مراحل» که نام سامانه (دامنه) در متنشان هست. وارد کردن دستی قبلی‌ها دست‌نخورده می‌ماند.
// همچنین فهرست سامانه‌ها را در docs/PORTALS.md می‌نویسد (هر سامانه، چند راهنما و کدام مرحله‌ها).
import fs from 'node:fs';
import path from 'node:path';

const dry = process.argv.includes('--dry');
const TARGETS = 'tools/shots/targets.json';
const root = 'src/content/guides';
const rx = /(?:https?:\/\/)?((?:[a-z0-9-]+\.)+(?:ir|com|org|net))(\/[^\s)\]»«،؛"]*)?/gi;
const plain = (s) => s.replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
const SKIP = new Set(['ac.ir']); // دامنه ناقص/کلی

const cfg = JSON.parse(fs.readFileSync(TARGETS, 'utf8'));
cfg.guides ??= {};
const portals = new Map(); // domain → [{code, n, text}]
let added = 0, kept = 0;

for (const cat of fs.readdirSync(root)) {
  const cd = path.join(root, cat);
  if (!fs.statSync(cd).isDirectory()) continue;
  for (const code of fs.readdirSync(cd)) {
    const f = path.join(cd, code, 'index.md');
    if (!fs.existsSync(f)) continue;
    const raw = fs.readFileSync(f, 'utf8');
    const body = raw.split(/\n---\n?/).slice(1).join('\n---\n');
    let inSteps = false, n = 0; const steps = [];
    for (const line of body.split('\n')) {
      if (/^##\s/.test(line)) inSteps = /مراحل/.test(line);
      if (!inSteps) continue;
      const m = line.match(/^\d+\.\s+(.*)$/);
      const st = line.match(/^:{3,4}step\[(.*)\]\s*$/);
      if (!m && !st) continue;
      n++;
      const text = plain((m ?? st)[1]);
      const ds = [...text.matchAll(rx)].map((x) => ({ d: x[1].toLowerCase().replace(/^www\./, ''), p: x[2] ?? '' })).filter((x) => !SKIP.has(x.d));
      if (!ds.length) continue;
      const first = ds[0];
      steps.push({ n, url: `https://${first.d}${first.p.replace(/[.،]+$/, '')}`, text });
      for (const x of ds) { if (!portals.has(x.d)) portals.set(x.d, []); portals.get(x.d).push({ code: code.toUpperCase(), n, text }); }
    }
    if (!steps.length) continue;
    const key = code.toUpperCase();
    if (cfg.guides[key] && !cfg.guides[key].auto) { kept++; continue; } // دستی‌ها را عوض نمی‌کنیم
    cfg.guides[key] = { auto: true, enabled: true, _title: raw.match(/^title:\s*"?([^"\n]+)/m)?.[1] ?? '', steps: steps.map((s) => ({
      n: s.n, url: s.url, alt: `نمایی از سامانه در مرحله ${s.n}: ${s.text.slice(0, 70)}`, waitFor: 'body',
    })) };
    added++;
  }
}
delete cfg.guides['EXAMPLE-001'];

const rows = [...portals.entries()].sort((a, b) => b[1].length - a[1].length);
const md = ['# فهرست سامانه‌ها (ساخته‌شده خودکار با `npm run targets`)', '', `سامانه‌هایی که در مرحله‌های راهنماها اسم برده شده‌اند: **${rows.length}**؛ مرحله‌های دارای آدرس: **${rows.reduce((a, [, v]) => a + v.length, 0)}**.`, '',
  '| سامانه | تعداد مرحله | راهنماها (مرحله) |', '|---|---|---|',
  ...rows.map(([d, v]) => `| \`${d}\` | ${v.length} | ${[...new Set(v.map((x) => `${x.code}(${v.filter((y) => y.code === x.code).map((y) => y.n).join('،')})`))].join(' · ')} |`), '',
  'نکته: بیشتر مرحله‌های بعد از «ورود» پشت لاگین‌اند و با `npm run shoot` گرفته نمی‌شوند؛ برای آن‌ها فیلم بگیرید و `npm run frames` بزنید.'].join('\n');

console.log(`${added} راهنما به targets اضافه/به‌روز شد (${kept} دستی دست‌نخورده)، ${rows.length} سامانه، ${rows.reduce((a, [, v]) => a + v.length, 0)} مرحله با آدرس.`);
if (!dry) {
  fs.writeFileSync(TARGETS, JSON.stringify(cfg, null, 2) + '\n');
  fs.writeFileSync('docs/PORTALS.md', md + '\n');
  console.log('نوشته شد: tools/shots/targets.json و docs/PORTALS.md');
}
