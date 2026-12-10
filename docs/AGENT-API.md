# راهنمای API و ایجنت‌ها (Claude و هر ایجنت دیگر)

## ۱) خواندن — API ایستا (بدون کلید)
بعد از دیپلوی، این آدرس‌ها JSON می‌دهند (پیشوند = آدرس سایت، مثلا `https://pourimoto.github.io/cafinetyar-docs`):
| آدرس | محتوا |
|---|---|
| `/api/index.json` | معرفی و فهرست endpointها |
| `/api/categories.json` | دسته‌ها + تعداد راهنما |
| `/api/guides.json` | فهرست سبک همه راهنماها (بدون متن) |
| `/api/guides/<دسته>/<کد>.json` | یک راهنما با متن Markdown (`body`) — مثلا `/api/guides/tax/tax-001.json` (کد با حروف کوچک) |
| `/api/search.json` | فهرست جستجو (عنوان، توضیح، خلاصه متن) |
فقط راهنماهای منتشرشده (`draft: false`) می‌آیند. سایت استاتیک و عمومی است، پس **این API کلید ندارد** و نباید چیز محرمانه‌ای در آن باشد.

## ۲) نوشتن — از راه مخزن گیت‌هاب
بک‌اند نداریم؛ نوشتن یعنی تغییر فایل‌ها و commit:
1. یک فایل Markdown با فرانت‌متر بسازید (`title, category, code, description, portal, difficulty, status`).
2. `npm run content -- ingest مسیر/فایل.md` ← اعتبارسنجی و کپی به `src/content/guides/<دسته>/<کد>/index.md` به‌صورت **پیش‌نویس**.
3. بعد از بازبینی: دوباره با `--publish` (یا خط `draft: true` را حذف کنید).
4. `npm run validate` همه راهنماها را می‌سنجد (`-- --warn` برای هشدار قیمت).
قواعد محتوا: فارسی، بدون قیمت، اطلاعات ۱۴۰۵، سینتکس callout (`:::info[عنوان]` ... `:::`)، مخاطب = اپراتور کافی‌نت.

## ۳) اسکرپر (ایده و ساختار، نه کپی متن)
```
npm run scrape -- discover cafeneti      # فهرست آدرس از sitemap
npm run scrape -- fetch cafeneti --limit 20
npm run scrape -- one samanehha https://...   # یک صفحه
npm run draft -- cafeneti                # طرح بازنویسی در drafts/
```
- خروجی خام در `scraped/` است و **در گیت commit نمی‌شود** (محتوای دیگران).
- robots.txt رعایت می‌شود و بین درخواست‌ها ۱٫۵ ثانیه وقفه است (`scraper/sources.json`).
- تصاویر منبع دانلود نمی‌شوند.
- برای سایت جدید یک بلوک در `sources.json` اضافه کنید.

## ۴) بازنویسی خودکار با Claude API (اختیاری)
کلید فقط روی کامپیوتر خودتان در `.env` (نمونه: `.env.example`) می‌ماند.
```
npm run rewrite -- scraped/cafeneti/<فایل>.json --category tax --code TAX-022 --dry-run
npm run rewrite -- scraped/cafeneti/<فایل>.json --category tax --code TAX-022
```
فقط **یادداشت‌های ساختاری** (سرفصل‌ها، مراحل، سامانه‌ها) به API می‌رود، نه متن کامل. خروجی در `drafts/rewritten/` است؛ باید دستی بازبینی و سپس `ingest` شود. مدل پیش‌فرض `claude-sonnet-5-5` است (`ANTHROPIC_MODEL` برای تغییر).


## فهرست جستجوی سایت
`/search-index.json` فهرست فشرده برای جستجوی مرورگر است (فیلدها: c کد، t عنوان، d توضیح، k دسته، s شناسه دسته، p سامانه، h سرفصل‌ها، x متن، u آدرس). برای ایجنت‌ها همان `/api/search.json` را استفاده کنید.
