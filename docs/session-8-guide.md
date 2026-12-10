# نشست ۸ — انتشار روی GitHub Pages و دامنه cafinetyar.ir (اجرای گام‌به‌گام)

این فایل «برگه اجرا» است؛ توضیح کامل هر مفهوم در `docs/deploy-and-ops-guide.md` آمده است. هر گام را که انجام دادید تیک بزنید.

## چه چیزهایی در این نشست آماده شد؟
- `og.png` از ۴۸۳ به ۸۸ کیلوبایت رسید (کیفیت دیداری حفظ شد).
- `npm run preflight`: بررسی یک‌جای تنظیمات، فایل‌های public، امنیت گیت (`.env`)، و اجرای validate، build، seo و review.
- `npm run domain -- cafinetyar.ir`: تنظیم دامنه بدون ویرایش دستی فایل (`-- --clear` برای برگشت به github.io).
- workflow گیت‌هاب سخت‌گیرتر شد: قبل از انتشار `validate` و بعد از build، `seo` و `review` اجرا می‌شوند؛ اگر خطا باشد سایت منتشر **نمی‌شود** و نسخه سالم قبلی می‌ماند.
- `README.md` برای مخزن.

## گام ۱ — بررسی روی کامپیوتر
- [ ] `npm install`
- [ ] `npm run preflight` ← باید «۰ خطا» بدهد (هشدار پیام‌رسان‌ها و git عادی است)

## گام ۲ — مخزن گیت‌هاب
- [ ] در گیت‌هاب مخزن **Public** با نام `cafinetyar-docs` بسازید (بدون README)
- [ ] در پوشه پروژه: `git init` ← `git branch -M main` ← `git add .` ← `git commit -m "نسخه اول"` ← `git remote add origin https://github.com/pourimoto/cafinetyar-docs.git` ← `git push -u origin main`
- [ ] Settings ← Pages ← Source = **GitHub Actions**
- [ ] تب Actions: اجرای سبز؛ سایت روی `https://pourimoto.github.io/cafinetyar-docs/` باز شود
- [ ] روی گوشی هم باز کنید (جستجو، یک راهنما، حالت تاریک)

## گام ۳ — دامنه
- [ ] دامنه `cafinetyar.ir` را از نماینده ثبت `.ir` بگیرید
- [ ] در پنل DNS: ۴ رکورد A (`185.199.108.153` تا `.111.153`) و CNAME برای `www` به `pourimoto.github.io` (IPها را با docs.github.com تطبیق دهید)
- [ ] `npm run domain -- cafinetyar.ir` ← `git add .` ← `git commit -m "دامنه"` ← `git push`
- [ ] گیت‌هاب ← Settings ← Pages ← Custom domain = `cafinetyar.ir` ← Save ← صبر تا «DNS check successful»
- [ ] تیک **Enforce HTTPS**
- [ ] تست `https://cafinetyar.ir` و `https://www.cafinetyar.ir`

## گام ۴ — تست از ایران (مهم)
- [ ] با اینترنت همراه اول، ایرانسل و ADSL سایت را باز کنید
- [ ] اگر باز نشد: `$env:CUSTOM_DOMAIN="cafinetyar.ir"; npm run build` (PowerShell) یا `CUSTOM_DOMAIN=cafinetyar.ir npm run build` (Mac/Linux) و پوشه `dist` را روی هاست ایرانی آپلود کنید

## گام ۵ — موتورهای جستجو
- [ ] Google Search Console ← Domain property ← تأیید با TXT ← ثبت `https://cafinetyar.ir/sitemap-index.xml`
- [ ] Bing Webmaster ← Import از Search Console

## گام ۶ — فعال‌کردن پیام‌رسان‌ها
هر پیام‌رسانی که آدرسش را تأیید کردید، در `src/data/site.json` ← `contact.messengers` ← `"enabled": true` ← commit و push.

## مشکل شناخته‌شده (کوچک)
در `public/og.png` دکمه زرد شماره تماس کمی روی خط توضیح «مالیات، بیمه، بانکی…» افتاده است. تأثیری روی کارکرد ندارد؛ در فرصت مناسب تصویر دوباره طراحی شود (۱۲۰۰×۶۳۰، زیر ۳۰۰ کیلوبایت).

## بعد از انتشار
برای هر تغییر محتوا: `docs/deploy-and-ops-guide.md` بخش ۵ و ۶.
