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

// ===== نشست ۹: خدمات حضوری/آنلاین، نقشه و نماد اعتماد =====
export const service = site.service;
export const loc = site.location;
export const hasCoords = typeof loc.lat === 'number' && typeof loc.lng === 'number';
export const hasMap = hasCoords || !!loc.neshanUrl;
export const telHref = `tel:+98${site.contact.phone.slice(1)}`;
export const landlineHref = `tel:+98${site.contact.landline.slice(1)}`;
export const fullAddress = `${loc.city}، ${loc.address}`;
/** لینک نقشه حتی بدون مختصات: جستجوی آدرس در گوگل‌مپ */
export const addressMapHref = hasCoords
  ? `https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}`
  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`;
export const waHref = (text = '') => `https://wa.me/${site.contact.phone.replace(/^0/, '98')}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
export const peyk = site.service.delivery;
/** دکمه‌های مسیریابی: نشان (لینک اشتراک‌گذاری خودتان)، گوگل‌مپ، ویز و اپ نقشه پیش‌فرض گوشی */
export const routeLinks: { id: string; label: string; href: string }[] = [
  ...(loc.neshanUrl ? [{ id: 'neshan', label: 'مسیریابی با نشان', href: loc.neshanUrl }] : []),
  ...(!hasCoords ? [{ id: 'google', label: 'مسیریابی در گوگل‌مپ', href: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${loc.city}، ${loc.address}`)}` }] : []),
  ...(hasCoords ? [
    { id: 'google', label: 'گوگل‌مپ', href: `https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}` },
    { id: 'waze', label: 'ویز', href: `https://waze.com/ul?ll=${loc.lat},${loc.lng}&navigate=yes` },
    { id: 'geo', label: 'اپ نقشه گوشی', href: `geo:${loc.lat},${loc.lng}?q=${loc.lat},${loc.lng}(${encodeURIComponent(loc.name)})` },
  ] : []),
];
export const DELIVERY = {
  remote: { badge: 'غیرحضوری · آنلاین، همه شهرها', title: 'کار را به ما بسپارید', text: 'نیازی به آمدن نیست. از هر شهری تماس بگیرید یا پیام بدهید، مدارک را بفرستید و ما کار را آنلاین برایتان انجام می‌دهیم.' },
  both: { badge: 'غیرحضوری + حضوری در بندرعباس', title: 'خودتان انجام می‌دهید یا به ما می‌سپارید؟', text: 'اگر در بندرعباس هستید می‌توانید حضوری بیایید؛ اگر شهر دیگری هستید، همین کار را آنلاین برایتان انجام می‌دهیم.' },
  bandarabbas: { badge: 'حضوری · فقط بندرعباس', title: 'این خدمت حضوری است', text: 'این کار فقط در بندرعباس و به‌صورت حضوری انجام می‌شود. اگر شهر دیگری هستید، با راهنمای بالا خودتان پیش بروید یا برای مشورت تماس بگیرید.' },
} as const;

// --- نشست ۱۹A: وضعیت کیفیت راهنما ---
export const QUALITY = {
  'verified-visual': { emoji: '🟢', label: 'تاییدشده و تصویری', note: 'مراحل را کسی واقعاً انجام داده و تصویر دارد.' },
  'verified-text': { emoji: '🟡', label: 'تاییدشده و متنی', note: 'متن بازبینی شده؛ هنوز تصویر مرحله‌ها ندارد.' },
  draft: { emoji: '🔴', label: 'پیش‌نویس', note: 'هنوز بازبینی نشده؛ پیش از انجام کار با منبع رسمی تطبیق دهید.' },
} as const;
export const showQualityBadges: boolean = (site as any).quality?.showBadges ?? true;
export const hideDrafts: boolean = (site as any).quality?.hideDrafts ?? false;
/** راهنما منتشر شود؟ (draft:true همیشه پنهان؛ 🔴 فقط وقتی quality.hideDrafts روشن باشد) */
export const isPublished = (g: { data: { draft?: boolean; quality?: string } }) =>
  !g.data.draft && !(hideDrafts && g.data.quality === 'draft');

// --- ویدیو (آپارات: قالب embed از خود aparat.com؛ صفحه پخش: aparat.com/v/<id>) ---
export const aparatEmbed = (id: string) => `https://www.aparat.com/video/video/embed/videohash/${id}/vt/frame`;
export const aparatPage = (id: string) => `https://www.aparat.com/v/${id}`;
export const mp4Url = (src: string) => (/^https?:\/\//.test(src) ? src : url('/' + src.replace(/^\/+/, '')));
