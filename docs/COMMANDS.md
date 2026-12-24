# چیت‌شیت دستورها

> ساخته‌شده خودکار از `tools/commands.json` با `npm run cheatsheet`. این فایل را دستی ویرایش نکنید.
> همه دستورها را در پوشه پروژه (کنار `package.json`) بزنید. دستور دارای `--` یعنی بعدش گزینه‌ها می‌آیند.

## ۰. داشبورد مدیریت (پیشنهاد اصلی)

| دستور | کار | مثال |
|---|---|---|
| `npm run dashboard` | داشبورد مدیریت را باز می‌کند؛ همه‌ی کارهای زیر با دکمه و بدون ترمینال انجام می‌شود | `npm run dashboard  ← یا فایل Start-Dashboard.bat را دوبار کلیک کنید؛ آدرس http://localhost:4399` |
| `npm run dashboard:setup` | Playwright و کرومیوم را فقط اگر نصب نیستند نصب می‌کند (مسیر کرومیوم از تنظیمات داشبورد) | `npm run dashboard:setup` |
| `npm run dashboard:test` | آزمون خودکار داشبورد روی یک کپی موقت از پروژه (به فایل‌های واقعی دست نمی‌زند) | `npm run dashboard:test` |
| `npm run postinstall` | خودکار بعد از npm install اجرا می‌شود: Playwright و کرومیوم را فقط اگر نباشند نصب می‌کند (در GitHub Actions کاری نمی‌کند) | `(خودکار؛ لازم نیست دستی بزنید)` |

## ۱. روزمره: ساخت، دیدن، بررسی

| دستور | کار | مثال |
|---|---|---|
| `npm run dev` | سایت را روی سیستم خودتان اجرا می‌کند و با هر ذخیره تازه می‌شود | `npm run dev  ← بعد http://localhost:4321/cafinetyar-docs/` |
| `npm run build` | نسخه نهایی سایت را در پوشه dist می‌سازد<br><small>💡 اگر بعد از تغییر افزونه یا کامپوننت چیز عجیبی دیدید: rm -rf .astro node_modules/.astro dist</small> | `npm run build` |
| `npm run preview` | نسخه ساخته‌شده (dist) را مثل سایت واقعی نشان می‌دهد | `npm run build && npm run preview` |
| `npm run preflight` | بررسی نهایی پیش از انتشار (تنظیمات، فایل‌ها، build، seo، review)<br><small>💡 اگر «آماده انتشار است» نوشت، git push کنید</small> | `npm run preflight` |

## ۲. کیفیت و سئو

| دستور | کار | مثال |
|---|---|---|
| `npm run validate` | فرانت‌مَتر و مراحل همه راهنماها را بررسی می‌کند (خطا و هشدار) | `npm run validate  /  npm run validate -- --warn` |
| `npm run seo` | ساختار سئوی صفحه‌های ساخته‌شده را بررسی می‌کند (title، canonical، schema…)<br><small>💡 بعد از build بزنید</small> | `npm run seo` |
| `npm run review` | گزارش کارهای باز: متن کوتاه، بدون تصویر، هشدارهای تایید | `npm run review` |
| `npm run tone` | لحن متن‌ها را با راهنمای صدا می‌سنجد | `npm run tone  /  npm run tone -- --list` |
| `npm run read` | قابل‌فهم بودن متن برای مبتدی را می‌سنجد (جمله بلند، اصطلاح بدون توضیح) | `npm run read -- src/content/guides/tax` |
| `npm run links` | برای راهنما/مقاله/قانون، لینک داخلی پیشنهاد می‌دهد | `npm run links -- TAX-001` |
| `npm run quality` | وضعیت اعتماد هر راهنما را نشان می‌دهد یا عوض می‌کند (🔴 🟡 🟢)<br><small>💡 فقط بعد از انجام واقعی کار روی سامانه 🟡/🟢 بزنید</small> | `npm run quality -- --list`<br>`npm run quality -- set TAX-011 verified-text` |
| `npm run content` | ابزار عمومی محتوا (validate، tone، steps، quality، ingest) | `npm run content -- ingest drafts/x.md --publish` |
| `npm run steps` | مرحله‌های یک راهنما را شماره‌دار فهرست می‌کند | `npm run steps -- TAX-001` |

## ۳. بخش‌های اختیاری و صفحه اول

| دستور | کار | مثال |
|---|---|---|
| `npm run features` | بخش‌های قوانین، مقاله‌ها، چاپ و دفتر فنی را روشن/خاموش می‌کند<br><small>💡 بعدش کش را پاک و build کنید</small> | `npm run features`<br>`npm run features -- on laws`<br>`npm run features -- off articles` |

## ۴. تصویر مرحله‌ها (۱۹C و ۱۹D)

| دستور | کار | مثال |
|---|---|---|
| `npm run targets` | از متن راهنماها فهرست سامانه‌ها و مرحله‌های دارای آدرس را می‌سازد (targets.json و PORTALS.md) | `npm run targets  /  npm run targets -- --dry` |
| `npm run shoot` | از صفحه‌های عمومی سامانه‌ها خودکار عکس می‌گیرد (تار، نقطه‌چین، کادر شماره‌دار)<br><small>💡 یک‌بار: npx playwright install chromium. صفحه رمزدار/کپچا رد می‌شود</small> | `npm run shoot -- --list`<br>`npm run shoot -- --check`<br>`npm run shoot -- VEH-001`<br>`npm run shoot -- --all`<br>`npm run shoot -- VEH-001 --mobile` |
| `npm run shoot:manual` | مرورگر دیده می‌شود؛ کپچا/پیامک را خودتان حل می‌کنید و «عکس بگیر» را می‌زنید | `npm run shoot:manual -- VEH-001` |
| `npm run frames` | از فیلم ضبط‌شده صفحه، با هر تغییر صفحه یک عکس بیرون می‌کشد<br><small>💡 نیاز به ffmpeg. بعد در استودیو «چند عکس پشت‌سرهم»</small> | `npm run frames -- فیلم.mp4 VEH-001`<br>`--sens 0.05`<br>`--every 3`<br>`--max 25` |

## ۵. جمع‌آوری و بازنویسی محتوا

| دستور | کار | مثال |
|---|---|---|
| `npm run scrape` | صفحه‌های منبع را مؤدبانه دانلود می‌کند (فقط برای طرح، نه کپی) | `npm run scrape -- discover cafeneti` |
| `npm run draft` | از داده‌های اسکرپ‌شده «پیش‌نویس طرح» می‌سازد | `npm run draft` |
| `npm run rewrite` | بازنویسی با Claude API (نیاز به کلید در .env) | `npm run rewrite -- scraped/x.json --category tax --code TAX-022 --dry-run` |

## ۶. دامنه و انتشار

| دستور | کار | مثال |
|---|---|---|
| `npm run domain` | دامنه سفارشی را در سایت تنظیم می‌کند (CNAME، sitemap، canonical) | `npm run domain -- cafinetyar.ir  /  npm run domain -- --clear` |
| `npm run cheatsheet` | همین چیت‌شیت را از tools/commands.json دوباره می‌سازد | `npm run cheatsheet  /  npm run cheatsheet -- --check` |

## ابزارهای بدون دستور

- **استودیو راهنما** (`tools/guide-studio/index.html`): فایل را با دابل‌کلیک در مرورگر باز کنید. index.md راهنما را بدهید؛ متن مرحله‌ها و مقاله، مرحله اضافه/حذف/جابه‌جا، عکس (چسباندن، چندتایی، از shoot/frames)، تار کردن، alt و نکته، و مشخصات سئو را ویرایش و خروجی zip بگیرید.

## گیت

- `git add . && git commit -m "توضیح"` — تغییرات را ذخیره (commit) می‌کند
- `git push` — می‌فرستد به گیت‌هاب؛ ساخت و انتشار خودکار شروع می‌شود

> بعد از هر نشست: اگر دستور تازه‌ای ساخته شد، یک ردیف در tools/commands.json بنویسید و «npm run cheatsheet» را بزنید.
