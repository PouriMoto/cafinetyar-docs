// کلید بخش‌های اختیاری سایت (قوانین، مقاله‌ها، چاپ و دفتر فنی).
// برای تغییر از «npm run features» استفاده کنید؛ آن دستور فایل‌های صفحه را هم جابه‌جا می‌کند.
import site from './data/site.json';

export type FeatureKey = 'laws' | 'articles' | 'printOffice' | 'tools';
export const features: Record<FeatureKey, boolean> = {
  laws: false, articles: false, printOffice: false, tools: false,
  ...((site as any).features ?? {}),
};
export const isOn = (k?: string) => !k || (features as Record<string, boolean>)[k] !== false;

/** آدرس‌هایی که به یک بخش خاموش می‌روند (برای حذف لینک از منو/فوتر) */
const PREFIX: Record<string, FeatureKey> = { '/laws/': 'laws', '/articles/': 'articles', '/print-technical-office/': 'printOffice', '/tools/': 'tools' };
export const hrefOn = (href: string) => {
  for (const [p, k] of Object.entries(PREFIX)) if (href.startsWith(p)) return features[k];
  return true;
};
