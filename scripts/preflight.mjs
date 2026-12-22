#!/usr/bin/env node
// بررسی پیش از انتشار:  npm run preflight
import fs from 'node:fs';
import { execSync, spawnSync } from 'node:child_process';

const site = JSON.parse(fs.readFileSync('src/data/site.json', 'utf8'));
let bad = 0, warn = 0;
const ok = (m) => console.log('✅', m);
const no = (m) => { bad++; console.log('❌', m); };
const w = (m) => { warn++; console.log('⚠️ ', m); };

// ۱) تنظیمات
const d = site.domain;
d.githubUser && d.repo ? ok(`مخزن: ${d.githubUser}/${d.repo}`) : no('githubUser یا repo در site.json خالی است');
d.customDomain ? (/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(d.customDomain) ? ok(`دامنه سفارشی: ${d.customDomain}`) : no('customDomain معتبر نیست')) : w('customDomain خالی است؛ سایت روی github.io منتشر می‌شود');
/^09\d{9}$/.test(site.contact.phone) ? ok('شماره تماس معتبر') : no('شماره تماس درست نیست');
const off = site.contact.messengers.filter((m) => !m.enabled).map((m) => m.label);
off.length ? w(`پیام‌رسان‌های غیرفعال: ${off.join('، ')}`) : ok('همه پیام‌رسان‌ها فعال‌اند');

// ۱.۵) آدرس، نقشه و نماد اعتماد (نشست ۹)
const L = site.location, T = site.trust;
L.address ? ok('آدرس دفتر ثبت شده') : w('آدرس دفتر (location.address) خالی است؛ فوتر فقط «برای دریافت آدرس تماس بگیرید» نشان می‌دهد');
typeof L.lat === 'number' && typeof L.lng === 'number' ? ok('مختصات نقشه ثبت شده') : w('مختصات (location.lat / lng) خالی است؛ دکمه‌های گوگل‌مپ و ویز نمایش داده نمی‌شوند');
L.neshanUrl ? (/^https:\/\//.test(L.neshanUrl) ? ok('لینک نشان ثبت شده') : no('location.neshanUrl باید با https:// شروع شود')) : w('لینک نشان (location.neshanUrl) خالی است؛ دکمه «مسیریابی با نشان» نمایش داده نمی‌شود');
L.mapImage && !fs.existsSync('public' + L.mapImage) ? no(`تصویر نقشه پیدا نشد: public${L.mapImage}`) : 0;
T.enamad.id && T.enamad.code ? ok('نماد اعتماد الکترونیکی تنظیم شده') : w('نماد اعتماد الکترونیکی (trust.enamad.id / code) هنوز خالی است');

// ۱.۷) چیت‌شیت دستورها
spawnSync('node', ['scripts/cheatsheet.mjs', '--check'], { stdio: 'pipe' }).status === 0 ? ok('چیت‌شیت دستورها کامل است') : w('چیت‌شیت دستورها کامل نیست: npm run cheatsheet -- --check');

// ۲) فایل‌های public
for (const f of ['favicon.png', 'icon-192.png', 'apple-touch-icon.png', 'og.png']) fs.existsSync('public/' + f) ? ok(`public/${f}`) : no(`public/${f} نیست`);
const og = fs.existsSync('public/og.png') ? fs.statSync('public/og.png').size / 1024 : 0;
og > 300 ? w(`og.png سنگین است (${og | 0} کیلوبایت؛ بهتر است زیر ۳۰۰)`) : ok(`og.png ${og | 0} کیلوبایت`);

// ۳) امنیت گیت
if (fs.existsSync('.git')) {
  try {
    const tracked = execSync('git ls-files', { encoding: 'utf8' });
    /(^|\n)\.env(\n|$)/.test(tracked) ? no('فایل .env داخل گیت است! کلید را ابطال کنید و git rm --cached .env بزنید') : ok('.env در گیت نیست');
    const status = execSync('git status --porcelain', { encoding: 'utf8' }).trim();
    status ? w('تغییرات commit نشده دارید (git add . && git commit)') : ok('همه تغییرات commit شده');
    const remote = execSync('git remote -v', { encoding: 'utf8' });
    remote.includes('github.com') ? ok('remote گیت‌هاب تنظیم است') : w('remote گیت‌هاب تنظیم نشده (git remote add origin ...)');
  } catch { w('خواندن وضعیت git ممکن نشد'); }
} else w('هنوز git init نشده است');
fs.existsSync('.github/workflows/deploy.yml') ? ok('workflow انتشار موجود است') : no('.github/workflows/deploy.yml نیست');

// ۴) ساخت و بازبینی
const run = (name, cmd) => { const r = spawnSync('npm', ['run', '-s', cmd], { encoding: 'utf8', shell: process.platform === 'win32' }); r.status === 0 ? ok(`${name} بدون خطا`) : (no(`${name} خطا دارد → npm run ${cmd}`), console.log((r.stdout + r.stderr).split('\n').slice(0, 8).join('\n'))); };
run('validate', 'validate');
run('build', 'build');
run('seo', 'seo');
run('review', 'review');

console.log(`\nنتیجه: ${bad} خطا، ${warn} هشدار`);
console.log(bad ? '⛔ اول خطاها را درست کنید.' : '🚀 آماده انتشار است. git push کنید.');
process.exit(bad ? 1 : 0);
