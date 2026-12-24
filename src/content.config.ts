import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// تاریخ بدون گیومه در فایل‌های دستی یا قدیمی هم پذیرفته شود
const dateText = (schema: z.ZodTypeAny) => z.preprocess((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v), schema);

// هر خدمت: src/content/guides/<دسته>/<کد>/index.md  (تصاویر کنار همان فایل)
const guides = defineCollection({
  loader: glob({
    pattern: '**/index.md',
    base: './src/content/guides',
    generateId: ({ entry }) => entry.replace(/\/index\.md$/, '').toLowerCase(),
  }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      description: z.string().optional(),
      category: z.string(),
      code: z.string(),
      priority: z.string().optional(),
      portal: z.string().optional(),
      season: z.string().default('Always'),
      difficulty: z.string().optional(),
      status: z.string().default('Ready'),
      cover: image().optional(),
      coverAlt: z.string().optional(),
      updated: dateText(z.string().optional()),
      related: z.array(z.string()).default([]),
      // --- نشست ۹: ساختار کاربرمحور / AEO ---
      seoTitle: z.string().optional(),                        // عنوان تگ <title> (اگر خالی باشد title)
      quickAnswer: z.string().max(400).optional(),            // پاسخ کوتاه و مستقیم (۱ تا ۳ جمله) بالای مقاله
      delivery: z.enum(['remote', 'both', 'bandarabbas']).default('remote'), // remote=آنلاین سراسر ایران؛ both=آنلاین + حضوری بندرعباس؛ bandarabbas=فقط حضوری بندرعباس
      peyk: z.boolean().default(false),                       // آیا ارسال خروجی با اسنپ‌پیک (بندرعباس) برای این خدمت مزیت است
      timeNeeded: z.string().optional(),                      // مثل «۱۰ تا ۱۵ دقیقه»
      faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
      laws: z.array(z.string()).default([]),                  // کدهای قانون مرتبط (LAW-...)
      draft: z.boolean().default(false),
      tools: z.array(z.string()).default([]),
      // --- نشست ۱۹A: عکس و نکته زیر هر مرحله، ویدیو، وضعیت کیفیت ---
      // n = شماره مرحله از بالای بخش «مراحل» (با `npm run steps -- CODE` فهرستش را ببینید)
      steps: z.array(z.object({
        n: z.number().int().positive(),
        image: image().optional(),                          // مسیر نسبی کنار index.md مثل ./steps/03.webp
        imageUrl: z.string().url().optional(),               // عکس بیرونی (مخزن/سرور دیگر)؛ فقط https؛ با داشبورد «فقط لینک نگه‌دار»
        alt: z.string().min(3).optional(),                  // متن جایگزین؛ با image یا imageUrl الزامی است (validate)
        hint: z.object({ type: z.enum(['tip', 'danger']), text: z.string().min(3) }).optional(), // 💡 نکته | ⚠️ هشدار
      })).default([]),
      // ویدیو بالای راهنما: آپارات (id = بخش آخر آدرس aparat.com/v/<id>) یا فایل mp4
      video: z.object({
        provider: z.enum(['aparat', 'mp4']),
        id: z.string().regex(/^[A-Za-z0-9]{3,16}$/).optional(),   // فقط آپارات
        src: z.string().optional(),                                // فقط mp4: آدرس کامل یا مسیر داخل public/
        title: z.string().min(3),
        description: z.string().optional(),
        duration: z.string().regex(/^PT(\d+H)?(\d+M)?(\d+S)?$/).optional(), // مثل PT2M30S
        uploaded: dateText(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),                  // تاریخ میلادی مثل 2026-12-20
        poster: image().optional(),                                // تصویر پوستر (برای پیش‌نمایش و سئو)
      }).refine((v) => (v.provider === 'aparat' ? !!v.id : !!v.src), { message: 'آپارات: id لازم است؛ mp4: src لازم است' }).optional(),
      // 🟢 verified-visual تاییدشده و تصویری · 🟡 verified-text تاییدشده و متنی · 🔴 draft پیش‌نویس (پیش‌فرض)
      quality: z.enum(['verified-visual', 'verified-text', 'draft']).default('draft'),
      official: z.string().optional(),                        // منبع رسمی (آدرس) برای تایید
    }),
});

// قوانین: src/content/laws/<LAW-...>.md ؛ کد: LAW-<اختصار قانون>[-<شماره ماده>]
const laws = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/laws', generateId: ({ entry }) => entry.replace(/\.md$/, '').toLowerCase() }),
  schema: ({ image }) => z.object({
      steps: z.array(z.object({
        n: z.number().int().positive(),
        image: image().optional(),                          // مسیر نسبی کنار index.md مثل ./steps/03.webp
        imageUrl: z.string().url().optional(),               // عکس بیرونی (مخزن/سرور دیگر)؛ فقط https؛ با داشبورد «فقط لینک نگه‌دار»
        alt: z.string().min(3).optional(),                  // متن جایگزین؛ با image یا imageUrl الزامی است (validate)
        hint: z.object({ type: z.enum(['tip', 'danger']), text: z.string().min(3) }).optional(), // 💡 نکته | ⚠️ هشدار
      })).default([]),
      // ویدیو بالای راهنما: آپارات (id = بخش آخر آدرس aparat.com/v/<id>) یا فایل mp4
      video: z.object({
        provider: z.enum(['aparat', 'mp4']),
        id: z.string().regex(/^[A-Za-z0-9]{3,16}$/).optional(),   // فقط آپارات
        src: z.string().optional(),                                // فقط mp4: آدرس کامل یا مسیر داخل public/
        title: z.string().min(3),
        description: z.string().optional(),
        duration: z.string().regex(/^PT(\d+H)?(\d+M)?(\d+S)?$/).optional(), // مثل PT2M30S
        uploaded: dateText(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),                  // تاریخ میلادی مثل 2026-12-20
        poster: image().optional(),                                // تصویر پوستر (برای پیش‌نمایش و سئو)
      }).refine((v) => (v.provider === 'aparat' ? !!v.id : !!v.src), { message: 'آپارات: id لازم است؛ mp4: src لازم است' }).optional(),
    portal: z.string().optional(),
    official: z.string().optional(),
    cover: image().optional(),
    coverAlt: z.string().optional(),
    code: z.string(),
    title: z.string(),
    seoTitle: z.string().optional(),
    description: z.string(),
    kind: z.enum(['law', 'article', 'principle', 'regulation']),
    lawCode: z.string(),                       // اختصار قانون مثل TAX یا CHK
    lawName: z.string(),
    articleNo: z.string().optional(),
    group: z.string(),                         // کلید گروه در src/data/law-groups.json
    quickAnswer: z.string().max(400),
    guides: z.array(z.string()).default([]),   // راهنماهای مرتبط
    keywords: z.array(z.string()).default([]),
    faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
    sourceNote: z.string().optional(),         // منبع و یادآوری تایید
    verified: z.boolean().default(false),      // تایید حقوقی شده؟
    updated: dateText(z.string().optional()),
    draft: z.boolean().default(false),
    tools: z.array(z.string()).default([]),
  }),
});

// مقاله‌ها: src/content/articles/<slug>.md ؛ توضیح ماندگار برای فهمیدن (جدا از «خدمات» که انجام کار است)
const articles = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/articles', generateId: ({ entry, data }) => String((data as any).slug ?? entry.replace(/\.md$/, '')).toLowerCase() }),
  schema: ({ image }) => z.object({
      steps: z.array(z.object({
        n: z.number().int().positive(),
        image: image().optional(),                          // مسیر نسبی کنار index.md مثل ./steps/03.webp
        imageUrl: z.string().url().optional(),               // عکس بیرونی (مخزن/سرور دیگر)؛ فقط https؛ با داشبورد «فقط لینک نگه‌دار»
        alt: z.string().min(3).optional(),                  // متن جایگزین؛ با image یا imageUrl الزامی است (validate)
        hint: z.object({ type: z.enum(['tip', 'danger']), text: z.string().min(3) }).optional(), // 💡 نکته | ⚠️ هشدار
      })).default([]),
      // ویدیو بالای راهنما: آپارات (id = بخش آخر آدرس aparat.com/v/<id>) یا فایل mp4
      video: z.object({
        provider: z.enum(['aparat', 'mp4']),
        id: z.string().regex(/^[A-Za-z0-9]{3,16}$/).optional(),   // فقط آپارات
        src: z.string().optional(),                                // فقط mp4: آدرس کامل یا مسیر داخل public/
        title: z.string().min(3),
        description: z.string().optional(),
        duration: z.string().regex(/^PT(\d+H)?(\d+M)?(\d+S)?$/).optional(), // مثل PT2M30S
        uploaded: dateText(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),                  // تاریخ میلادی مثل 2026-12-20
        poster: image().optional(),                                // تصویر پوستر (برای پیش‌نمایش و سئو)
      }).refine((v) => (v.provider === 'aparat' ? !!v.id : !!v.src), { message: 'آپارات: id لازم است؛ mp4: src لازم است' }).optional(),
    portal: z.string().optional(),
    official: z.string().optional(),
    cover: image().optional(),
    coverAlt: z.string().optional(),
    code: z.string(),                                      // ART-<موضوع>-<شماره> مثل ART-JUD-001
    slug: z.string(),                                      // آدرس لاتین کوتاه
    title: z.string(),
    seoTitle: z.string().optional(),
    description: z.string(),
    topic: z.string(),                                     // slug دسته در categories.json
    level: z.enum(['مبتدی', 'متوسط', 'پیشرفته']).default('مبتدی'),
    readingMinutes: z.number().optional(),
    quickAnswer: z.string().max(420),
    learn: z.array(z.string()).default([]),                // «بعد از خواندن این مقاله می‌دانید...»
    glossary: z.array(z.object({ term: z.string(), meaning: z.string() })).default([]),
    faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
    guides: z.array(z.string()).default([]),               // خدمت‌های مرتبط (کد راهنما)
    laws: z.array(z.string()).default([]),                 // قوانین مرتبط (LAW-...)
    related: z.array(z.string()).default([]),              // مقاله‌های مرتبط (slug)
    verified: z.boolean().default(false),
    updated: dateText(z.string().optional()),
    draft: z.boolean().default(false),
    tools: z.array(z.string()).default([]),
  }),
});

export const collections = { guides, laws, articles };
