#!/usr/bin/env node
// تغییر دامنه سفارشی:  npm run domain -- cafinetyar.ir   |   npm run domain -- --clear
import fs from 'node:fs';
const f = 'src/data/site.json';
const s = JSON.parse(fs.readFileSync(f, 'utf8'));
const arg = (process.argv[2] ?? '').trim().toLowerCase();
if (!arg) { console.log(`دامنه فعلی: ${s.domain.customDomain || '(خالی = github.io)'}\nمثال: npm run domain -- cafinetyar.ir   یا   npm run domain -- --clear`); process.exit(0); }
if (arg === '--clear') s.domain.customDomain = '';
else {
  if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(arg)) { console.log('❌ دامنه معتبر نیست؛ بدون https:// و بدون اسلش بنویسید. مثال: cafinetyar.ir'); process.exit(1); }
  s.domain.customDomain = arg;
}
fs.writeFileSync(f, JSON.stringify(s, null, 2) + '\n');
console.log(`✅ customDomain = "${s.domain.customDomain}"\nبعدش: git add . && git commit -m "دامنه" && git push`);
