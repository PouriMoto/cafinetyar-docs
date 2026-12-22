# کافی نت یار — راهنمای گام‌به‌گام خدمات

سایت استاتیک ساخته‌شده با [Astro](https://astro.build)؛ محتوا فایل‌های Markdown فارسی است.

## دستورها
| دستور | کار |
|---|---|
| `npm install` | نصب (بار اول) |
| `npm run dev` | نمایش زنده روی کامپیوتر |
| `npm run build` | ساخت نهایی در `dist/` |
| `npm run validate` / `seo` / `review` | بررسی محتوا، سئو و کیفیت سایت |
| `npm run preflight` | بررسی کامل پیش از انتشار |
| `npm run domain -- cafinetyar.ir` | تنظیم دامنه |

## ساختار
- `src/content/guides/<دسته>/<کد>/index.md` — راهنماها
- `src/data/site.json` و `categories.json` — تنظیمات و دسته‌ها
- `docs/` — راهنماهای کار (شروع از `deploy-and-ops-guide.md`)
- `PROJECT.md` — تنها سند زنده‌ی پروژه؛ `CHANGELOG.md` — نسخه‌ها؛ **داشبورد: `Start-Dashboard.bat`** (راهنما: `docs/DASHBOARD-GUIDE.md`)

انتشار: هر push روی `main` سایت را با GitHub Actions به GitHub Pages می‌برد.
