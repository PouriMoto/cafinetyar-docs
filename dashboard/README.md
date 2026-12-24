# داشبورد کافی‌نت‌یار (نسخه‌ی 0.1.0؛ امکانات تازه‌تر در docs/DASHBOARD-GUIDE.md) — راهنمای فنی

سرور محلی Node.js (≥۲۰) **بدون هیچ بسته‌ی npm**؛ رابط ES-module بدون build. راهنمای کاربر: `docs/DASHBOARD-GUIDE.md`.

```
dashboard/
  core/      server, auth(scrypt), store(settings/secrets), content(scan/watch/edit), snapshots(undo),
             runner(allow-list commands), media(sharp/dhash/attachments), github(Git Data API), summary(AI handoff/semver), setup(playwright/chromium)
  adapters/cafinetyar/   تنها بخشی که ساختار پروژه را می‌داند
  ui/        app.js(router/login/home/list) item.js ops.js admin.js capture.js lib.js style.css
  test/e2e.test.mjs      آزمون سرتاسری روی کپی موقت پروژه
  dashboard.config.json  تنظیم ثابت (بدون راز): انواع محتوا، دستورها و ریسک، مسیرهای مجاز ارسال
  .data/                 (ignore) auth.json, settings.json, secrets.json, log.jsonl, snapshots/, touched.json, seen.json
```
- متغیرهای آزمون/توسعه: `DASHBOARD_ROOT`, `DASHBOARD_DATA`, `DASHBOARD_PORT`, `CAFI_GITHUB_API`.
- کاربران: `node core/auth-cli.mjs list|set <mobile>|remove <mobile>` (`DASH_PW` برای رمز غیرتعاملی).
- آزمون: `npm run dashboard:test` (۳۰ آزمون؛ فایل‌های واقعی را تغییر نمی‌دهد).
- امنیت: bind به 127.0.0.1 (مگر حالت موبایل)، بررسی Host، هدر `x-requested-with` برای POST/PUT/DELETE، کوکی HttpOnly+SameSite=Strict، قفل ۵ تلاش، فایل‌دهی فقط از `src/content, public, drafts, .data/uploads/videos` (مسیر حل‌شده + realpath)، دستورها فقط از فهرست مجاز و بدون shell، آدرس‌های داخلی در دانلود عکس مسدود.
- لاگ ماشین‌خوان: `.data/log.jsonl` (schema v1)؛ خلاصه‌ی هوش مصنوعی: `GET /api/ai-summary`.
