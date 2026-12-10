import site from './data/site.json';

/** آدرس داخلی با در نظر گرفتن base (گیت‌هاب یا دامنه) */
export const url = (p = '/') => {
  const b = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${b}${p.startsWith('/') ? p : '/' + p}`;
};
export const absUrl = (p = '/', origin?: URL) =>
  new URL(url(p), origin ?? import.meta.env.SITE).href;

export const toFa = (n: number | string) =>
  String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);

export const contact = site.contact;
export const enabledMessengers = site.contact.messengers.filter((m) => m.enabled && m.url);

// ===== رابط اپ‌گونه: آیکون و رنگ هر دسته/خدمت =====
import cats from './data/categories.json';
export const catBySlug = Object.fromEntries(cats.map((c) => [c.slug, c])) as Record<string, (typeof cats)[number]>;
const KW: [RegExp, string][] = [
  [/پرینت|چاپ/, 'printer'], [/اسکن/, 'scan'], [/کپی/, 'copy'], [/مالیات|اظهارنامه/, 'receipt-tax'], [/چک|صیاد/, 'writing-sign'],
  [/بیمه/, 'shield-check'], [/کارت ملی|شناسنامه|هویت/, 'id'], [/گواهینامه|پاسپورت|گذرنامه/, 'license'],
  [/خودرو|ماشین|پلاک|خلافی|موتور/, 'car'], [/ملک|املاک|اجاره|سند/, 'building-estate'], [/قبض|برق|گاز/, 'bulb'],
  [/سیم‌?کارت|موبایل|اینترنت|همراه/, 'device-mobile'], [/دانشگاه|دانشجو|کنکور|آزمون/, 'school'],
  [/دادگاه|قضایی|دادخواست|شکایت|ثنا/, 'scale'], [/سلامت|دارو|پزشک|نسخه|بیمار/, 'stethoscope'],
  [/یارانه|بهزیستی|کمک‌?هزینه/, 'heart-handshake'], [/گمرک|واردات|صادرات|ترخیص/, 'ship'], [/زیارت|حرم/, 'building-mosque'],
  [/ثبت‌?\s?نام/, 'user-check'], [/وام|بانک|شبا|حساب/, 'building-bank'], [/کسب|جواز|پروانه|صنفی/, 'building-store'],
];
export const guideIcon = (title: string, fallback: string) => KW.find(([r]) => r.test(title))?.[1] ?? fallback;
