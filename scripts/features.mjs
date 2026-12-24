// روشن/خاموش کردن بخش‌های اختیاری سایت.
//   npm run features                 ← وضعیت فعلی را نشان می‌دهد
//   npm run features -- off laws     ← قوانین را از سایت برمی‌دارد
//   npm run features -- on laws      ← دوباره روشن می‌کند
// بخش‌ها: laws (قوانین) · articles (مقاله‌ها) · printOffice (چاپ و دفتر فنی)
// کار دستور: کلید features در src/data/site.json را عوض می‌کند و فایل صفحه‌ها را بین
// src/pages و src/_parked/pages جابه‌جا می‌کند (پوشه‌ای که با _ شروع شود جزو سایت ساخته نمی‌شود).
// محتوا (فایل‌های .md قوانین و مقاله‌ها) هرگز پاک نمی‌شود.
import fs from 'node:fs';
import path from 'node:path';

const SITE = 'src/data/site.json';
const MAP = {
  laws: { title: 'قوانین', pages: ['laws'] },
  articles: { title: 'مقاله‌ها', pages: ['articles'] },
  tools: { title: 'ابزارها', pages: ['tools'] },
  printOffice: { title: 'چاپ و دفتر فنی', pages: ['print-technical-office.astro'] },
};
const live = (p) => path.join('src/pages', p);
const parked = (p) => path.join('src/_parked/pages', p);

const site = JSON.parse(fs.readFileSync(SITE, 'utf8'));
site.features ??= {};
const [, , cmd, key] = process.argv;

function move(from, to) {
  if (!fs.existsSync(from)) return false;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.rmSync(to, { recursive: true, force: true });
  fs.renameSync(from, to);
  return true;
}

if (cmd === 'on' || cmd === 'off') {
  if (!MAP[key]) { console.error(`بخش ناشناخته: ${key}\nگزینه‌ها: ${Object.keys(MAP).join(' · ')}`); process.exit(1); }
  const on = cmd === 'on';
  for (const p of MAP[key].pages) on ? move(parked(p), live(p)) : move(live(p), parked(p));
  site.features[key] = on;
  fs.writeFileSync(SITE, JSON.stringify(site, null, 2) + '\n');
  console.log(`${on ? '✅ روشن شد' : '⏸  خاموش شد'}: ${MAP[key].title}`);
  console.log('بعدش: rm -rf .astro node_modules/.astro dist && npm run build');
} else {
  console.log('وضعیت بخش‌های اختیاری:');
  for (const [k, v] of Object.entries(MAP)) {
    const flag = site.features[k] === true;
    const there = v.pages.every((p) => fs.existsSync(flag ? live(p) : parked(p)));
    console.log(`  ${flag ? '🟢 روشن ' : '⚪ خاموش'}  ${k.padEnd(12)} ${v.title}${there ? '' : '   ⚠️ فایل صفحه سر جای خودش نیست'}`);
  }
  console.log('\nتغییر: npm run features -- on|off <laws|articles|printOffice|tools>');
}
