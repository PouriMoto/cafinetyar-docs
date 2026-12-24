# نشست ۸ — انتشار روی GitHub Pages و دامنه cafinetyar.ir (اجرای گام‌به‌گام)

این فایل «برگه اجرا» است؛ توضیح کامل هر مفهوم در «پیوست» پایین همین فایل آمده است. هر گام را که انجام دادید تیک بزنید.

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
برای هر تغییر محتوا: بخش ۵ و ۶ پیوست همین فایل.

---

# پیوست: گیت، گیت‌هاب، دامنه و مدیریت سایت

#### ۰) تصویر کلی: سایت چطور آنلاین می‌شود؟
```
فایل‌های شما  →  commit و push به گیت‌هاب  →  GitHub Actions سایت را می‌سازد (npm run build)  →  GitHub Pages منتشر می‌کند
```
- سرور و دیتابیس ندارید؛ سایت فقط فایل‌های ثابت (HTML/CSS/JS) است.
- هر بار روی شاخه `main` چیزی push کنید، ۱ تا ۳ دقیقه بعد سایت خودش به‌روز می‌شود.
- فایل فرمان خودکار: `.github/workflows/deploy.yml` (ساختن سایت با Node 22 و انتشار پوشه `dist`). لازم نیست دستش بزنید. اگر لازم شد دستی اجرا شود: تب **Actions** ← «Deploy to GitHub Pages» ← **Run workflow**.

---

#### ۱) یک‌بار برای همیشه: نصب ابزارها
1. **Git**: از git-scm.com نصب کنید. بعد در ترمینال (در ویندوز: Git Bash) فقط یک‌بار:
   ```
   git config --global user.name "نام شما"
   git config --global user.email "ایمیل حساب گیت‌هاب"
   ```
2. **Node.js نسخه ۲۲** از nodejs.org (برای اجرای سایت روی کامپیوتر خودتان؛ اگر فقط از وب‌سایت گیت‌هاب ویرایش می‌کنید لازم نیست).
3. حساب گیت‌هاب (کاربر فعلی پروژه: `pourimoto`) و **فعال‌کردن ورود دومرحله‌ای (2FA)** در Settings ← Password and authentication.
4. برای push از کامپیوتر: ساده‌ترین راه برنامه **GitHub Desktop** یا ورود با مرورگر هنگام اولین push (Git Credential Manager) است.

#### ۲) ساخت مخزن و اولین push
1. در گیت‌هاب: **New repository** ← نام دقیقاً `cafinetyar-docs` (با `site.json` یکی باشد) ← **Public** ← بدون README ← Create.
   - حساب رایگان برای GitHub Pages به مخزن **عمومی** نیاز دارد؛ یعنی کد و محتوای راهنماها برای همه قابل مشاهده است. چیز محرمانه‌ای در آن نگذارید.
2. پوشه پروژه را از zip باز کنید، در همان پوشه ترمینال باز کنید و بزنید:
   ```
   git init
   git branch -M main
   git add .
   git commit -m "نسخه اول سایت"
   git remote add origin https://github.com/pourimoto/cafinetyar-docs.git
   git push -u origin main
   ```
3. فایل `.gitignore` قبلاً درست است: `node_modules`، `dist`، `.env` و `scraped/` وارد گیت نمی‌شوند. **هرگز** فایل `.env` (کلید Claude API) را در گیت‌هاب نگذارید.

#### ۳) روشن‌کردن GitHub Pages
1. مخزن ← **Settings** ← **Pages** ← بخش *Build and deployment* ← **Source = GitHub Actions** (نه «Deploy from a branch»).
2. تب **Actions**: باید یک اجرای سبز ببینید. اگر قرمز بود، روی آن بزنید و خطا را بخوانید (جدول عیب‌یابی پایین).
3. آدرس موقت سایت: `https://pourimoto.github.io/cafinetyar-docs/`

---

#### ۴) دامنه `cafinetyar.ir`: گرفتن، اتصال، تنظیم
##### الف) گرفتن دامنه
- دامنه `.ir` را باید از یکی از **نمایندگی‌های ثبت دامنه ایرانی** (دارای مجوز از nic.ir) بخرید. معمولاً مدارک هویتی شما (کد ملی/مدارک شرکت) و ثبت‌نام در سامانه nic.ir لازم است. قیمت و شرایط هر نماینده فرق دارد؛ پیش از خرید چند نماینده را مقایسه کنید.
- بعد از ثبت، به **پنل مدیریت DNS** دامنه دسترسی دارید (در پنل نماینده، یا اگر Name Server را به سرویسی مثل Cloudflare بدهید، در همان‌جا).

##### ب) رکوردهای DNS (در پنل DNS دامنه)
| نوع | نام (Host) | مقدار |
|---|---|---|
| A | `@` (خود دامنه) | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| CNAME | `www` | `pourimoto.github.io` |
(اختیاری، برای IPv6: چهار رکورد AAAA با مقدارهای `2606:50c0:8000::153` تا `2606:50c0:8003::153`.) آدرس‌ها را پیش از ثبت با صفحه «Managing a custom domain for your GitHub Pages site» در docs.github.com تطبیق دهید؛ ممکن است گیت‌هاب آن‌ها را تغییر دهد. رکوردهای قدیمی A/CNAME ناسازگار را پاک کنید.

##### پ) اعلام دامنه به پروژه
1. فایل `src/data/site.json` ← بخش `domain` ← مقدار `"customDomain": "cafinetyar.ir"` (بدون https و بدون اسلش).
2. commit و push. سایت خودکار فایل `CNAME` را می‌سازد و آدرس‌ها را روی ریشه `/` تنظیم می‌کند (دیگر `/cafinetyar-docs/` در آدرس‌ها نیست).
3. گیت‌هاب: **Settings ← Pages ← Custom domain** ← `cafinetyar.ir` ← Save. صبر کنید تا «DNS check successful» بیاید (چند دقیقه تا چند ساعت؛ گاهی تا ۲۴ ساعت).
4. تیک **Enforce HTTPS** را بزنید (گواهی رایگان Let's Encrypt را خودش می‌گیرد؛ اگر تیک غیرفعال بود یعنی هنوز در حال صدور است).
5. تست: `https://cafinetyar.ir` و `https://www.cafinetyar.ir` (گیت‌هاب خودش یکی را به دیگری هدایت می‌کند).

> اگر ترجیح می‌دهید آدرس اصلی `www.cafinetyar.ir` باشد، همان را در `customDomain` بنویسید و در DNS هم رکوردهای بالا را نگه دارید؛ دامنه بدون www خودکار به آن هدایت می‌شود. (همان روشی که برای haramapp.ir استفاده کرده‌اید.)

##### ت) هشدار مهم درباره دسترسی کاربران ایرانی
من نمی‌توانم از اینجا تأیید کنم که GitHub Pages روی همه اپراتورهای ایران بدون مشکل باز می‌شود؛ وضعیت فیلتر و محدودیت‌ها تغییر می‌کند. **پیش از معرفی سایت** آن را با اینترنت همراه‌اول، ایرانسل و ADSL تست کنید.
راه جایگزین (بدون تغییر کد): خروجی سایت یک پوشه ثابت است. دستورهای `CUSTOM_DOMAIN=cafinetyar.ir npm run build` (در ویندوز PowerShell: `$env:CUSTOM_DOMAIN="cafinetyar.ir"; npm run build`) پوشه `dist` را می‌سازد و می‌توانید آن را روی هر هاست ایرانی (cPanel، لیارا، آروان‌کلود و …) آپلود کنید. در این حالت فایل‌ها باید در ریشه دامنه باشند.

---

#### ۵) کار روزانه: تغییر و انتشار
##### روش آسان (بدون نصب چیزی): از سایت گیت‌هاب
- **ویرایش یک راهنما**: مخزن ← `src/content/guides/<دسته>/<کد>/index.md` ← آیکن مداد ✏️ ← تغییر ← **Commit changes** (روی main). تا ۳ دقیقه بعد سایت به‌روز است.
- **افزودن فایل/عکس**: همان پوشه ← **Add file ← Upload files** ← Commit.

##### روش کامل (روی کامپیوتر خودتان)
```
git pull                  # آخرین تغییرات را بگیر
npm install               # فقط بار اول یا وقتی package.json عوض شد
npm run dev               # نمایش زنده روی http://localhost:4321/cafinetyar-docs/
npm run validate          # بررسی محتوا
npm run build             # ساخت نهایی
npm run review            # بازبینی لینک‌ها و کیفیت
git add .
git commit -m "توضیح کوتاه تغییر"
git push
```
اگر خواستید تغییرات بزرگ را بی‌خطر امتحان کنید: `git switch -c test-ایده` ← کار ← push ← در گیت‌هاب **Pull request** بسازید ← بعد از بررسی **Merge** (فقط merge روی main منتشر می‌شود).

#### ۶) افزودن راهنمای جدید (گام‌به‌گام)
1. پوشه بسازید: `src/content/guides/<دسته>/<کد>/` مثلا `src/content/guides/tax/TAX-022/`. کد باید یکتا باشد و پوشه همان کد (حروف بزرگ).
2. داخلش فایل `index.md` با این الگو:
   ```
   ---
   title: "عنوان خدمت"
   description: "یک جمله ۶۰ تا ۱۸۰ حرفی: چه کاری، از کدام سامانه، چه مدارکی."
   category: "tax"
   code: "TAX-022"
   priority: "B"
   portal: "نام سامانه"
   related: ["TAX-001"]
   updated: "1405/09/20"
   ---

   :::summary[خلاصه سریع]
   در یک یا دو جمله: چه کسی، با کدام مدارک، در چند مرحله.
   :::

   ## مدارک لازم
   - مورد اول
   - مورد دوم

   ## مراحل
   :::step[ورود به سامانه]
   توضیح مرحله اول
   ![توضیح تصویر](./step1.webp)
   :::
   ```
3. نوع‌های جعبه: `summary`, `note`, `tip`, `success`, `warning`, `danger`. قواعد: فارسی، **بدون قیمت** (تعرفه‌ها عوض می‌شوند)، اطلاعات ۱۴۰۵.
4. تصویر شاخص (اختیاری): `cover.webp` (۱۶۰۰×۹۰۰) کنار فایل و در بالای `index.md` بنویسید `cover: ./cover.webp` و `coverAlt: "توضیح"`.
5. تصویر مراحل: عرض حدود ۱۰۰۰ پیکسل، WebP، زیر ۱۵۰ کیلوبایت، اطلاعات شخصی/کد ملی در تصویر محو شود.
6. اگر هنوز آماده نیست: خط `draft: true` را اضافه کنید؛ منتشر نمی‌شود. (راه دیگر: `npm run content -- ingest فایل.md` که به‌صورت پیش‌نویس وارد می‌کند و بعد با `--publish` منتشر می‌شود.)
7. `npm run validate` ← `npm run dev` برای دیدن ← commit و push.

> دسته جدید می‌خواهید؟ در `src/data/categories.json` یک مورد با `slug`, `title`, `description`, `ti` (نام آیکون Tabler) و `tone` (رنگ) اضافه کنید.

#### ۷) تنظیمات مهم و محل هرکدام
| می‌خواهید… | کجا |
|---|---|
| شماره تماس، نام، سال، منوی پایین | `src/data/site.json` |
| فعال‌کردن تلگرام/بله/روبیکا/ایتا/شاد/اینستاگرام | `site.json` ← `contact.messengers` ← `"enabled": true` برای مورد تأییدشده |
| رنگ/آیکون دسته‌ها | `src/data/categories.json` |
| تصویر اشتراک‌گذاری شبکه‌ها | `public/og.png` (۱۲۰۰×۶۳۰، بهتر زیر ۳۰۰ کیلوبایت) |
| آیکون سایت | `public/favicon.png`, `icon-192.png`, `apple-touch-icon.png` |
| دامنه | `site.json` ← `domain.customDomain` |
| ظاهر کلی/رنگ برند | `src/styles/global.css` (بالای فایل، متغیرهای `--primary` و …) |
| sitemap، robots، llms.txt، API | خودکار ساخته می‌شوند؛ دست نزنید |

#### ۸) بعد از انتشار: گوگل و بینگ
1. **Google Search Console** ← افزودن ملک (Domain property) ← تأیید با رکورد TXT در DNS.
2. بخش Sitemaps: `https://cafinetyar.ir/sitemap-index.xml` را ثبت کنید.
3. **Bing Webmaster Tools**: می‌توانید همه‌چیز را از Search Console وارد کنید.
4. تست‌ها: `https://cafinetyar.ir/robots.txt`، `/sitemap-index.xml`، `/llms.txt`، و صفحه جستجو (`/search/` عمداً در نتایج گوگل نمی‌آید).

#### ۹) بازگشت به نسخه قبلی (اگر چیزی خراب شد)
- گیت‌هاب ← **Commits** ← کامیت مشکل‌دار ← **Revert** ← Create PR/merge؛ سایت دوباره ساخته می‌شود.
- در ترمینال: `git revert HEAD` سپس `git push`.
- هر نسخه قبلی در تاریخچه گیت می‌ماند؛ هیچ چیز با push از بین نمی‌رود.

#### ۱۰) عیب‌یابی
| نشانه | علت و راه‌حل |
|---|---|
| Actions قرمز، خطای frontmatter/Zod | فیلد بد در `index.md` (علامت `"` یا `---` ناقص، category نادرست). فایل را با الگوی بالا مقایسه و `npm run validate` را اجرا کنید |
| سایت بدون استایل/تصویر شکسته | `customDomain` با DNS هماهنگ نیست یا base اشتباه است. اگر روی github.io هستید `customDomain` خالی باشد |
| بعد از ست‌کردن دامنه ۴۰۴ می‌دهد | DNS هنوز نرسیده یا Custom domain در Pages ذخیره نشده؛ ۱ تا ۲۴ ساعت صبر و رکوردها را با `nslookup cafinetyar.ir` بررسی کنید |
| «Enforce HTTPS» غیرفعال | گواهی در حال صدور است؛ صبر کنید یا دامنه را حذف و دوباره Save کنید |
| فایل `CNAME` پاک می‌شود | درست است؛ از `customDomain` ساخته می‌شود. مقدار آن را در `site.json` نگه دارید |
| جستجو چیزی پیدا نمی‌کند | راهنما `draft: true` دارد یا build نشده؛ `npm run build` و `description` را بررسی کنید |
| `git push` رد می‌شود (rejected) | ابتدا `git pull` بزنید، تداخل را حل و دوباره push کنید |
| تغییر زنده نمی‌شود | ۱ تا ۳ دقیقه صبر؛ مرورگر را Hard refresh (Ctrl+Shift+R) کنید؛ در Actions اجرا را ببینید |

#### ۱۱) امنیت و نگه‌داری
- 2FA گیت‌هاب را روشن نگه دارید و رمز را جای دیگری استفاده نکنید.
- `.env` و کلید API هرگز commit نشود. اگر اشتباهاً رفت: کلید را در Anthropic Console **ابطال و دوباره بسازید**.
- ماهی یک بار: `npm outdated` و `npm audit`؛ بعد از به‌روزرسانی، `npm run build` و `npm run review` را بزنید.
- از پوشه پروژه (یا همان مخزن گیت‌هاب) پشتیبان دارید؛ یک zip دوره‌ای هم کنار خود نگه دارید.
- هر زمان قیمت/قانون ۱۴۰۶ عوض شد، سال را در `site.json` و محتوای هر راهنما به‌روز کنید و `updated` را تغییر دهید.

#### ۱۲) فهرست آخرین بررسی قبل از معرفی سایت
- [ ] Actions سبز و Pages روی «GitHub Actions»
- [ ] `customDomain` تنظیم، DNS درست، HTTPS روشن
- [ ] تست روی موبایل (همراه اول و ایرانسل) و دسکتاپ
- [ ] شماره تماس و پیام‌رسان‌های فعال‌شده را یک بار امتحان کنید
- [ ] `npm run validate`، `npm run seo`، `npm run review` بدون خطا
- [ ] `og.png` و favicon نهایی
- [ ] Search Console و sitemap ثبت شد
- [ ] ۴ راهنمای «نیاز به تایید ۱۴۰۵» (BUS-011, BUS-016, TAX-013, TAX-021) بازبینی شد
