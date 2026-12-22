// نشست ۱۹C: از فیلم ضبط‌شده صفحه، خودکار عکس مرحله‌ها را بیرون می‌کشد (هر جا صفحه عوض شود یک عکس).
//   npm run frames -- ویدیو.mp4 TAX-001               ← تشخیص خودکار تغییر صفحه
//   npm run frames -- ویدیو.mp4 TAX-001 --sens 0.05   ← حساس‌تر (عکس بیشتر)؛ پیش‌فرض ۰٫۰۸
//   npm run frames -- ویدیو.mp4 TAX-001 --every 3     ← هر ۳ ثانیه یک عکس (اگر تشخیص خودکار کم بود)
//   npm run frames -- ویدیو.mp4 TAX-001 --max 25      ← حداکثر تعداد عکس (پیش‌فرض ۳۰)
// نیاز: نصب ffmpeg روی سیستم. خروجی: drafts/frames/<کد>/ (webp عرض ≤۱۰۰۰ + review.html)
// بعد در «استودیو راهنما» دکمه «چند عکس پشت‌سرهم» را بزنید و این عکس‌ها را بدهید.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const pos = a.filter((x, i) => !x.startsWith('--') && !(i > 0 && a[i - 1].startsWith('--')));
const [video, codeRaw] = pos;
if (!video || !codeRaw) { console.error('استفاده: npm run frames -- فیلم.mp4 TAX-001 [--sens 0.08] [--every 3] [--max 30]'); process.exit(1); }
if (!fs.existsSync(video)) { console.error(`فایل پیدا نشد: ${video}`); process.exit(1); }
if (spawnSync('ffmpeg', ['-version']).error) { console.error('ffmpeg نصب نیست. (ویندوز: winget install ffmpeg ؛ مک: brew install ffmpeg)'); process.exit(1); }

const code = codeRaw.toUpperCase();
const sens = Number(opt('--sens', '0.08')), every = Number(opt('--every', '0')), max = Number(opt('--max', '30'));
const out = path.join('drafts/frames', code);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// ۱) فریم‌ها: تغییر صحنه (یا هر N ثانیه)؛ ۰٫۸ ثانیه صبر تا انیمیشن صفحه تمام شود
const vf = (every > 0 ? `fps=1/${every}` : `select='gt(scene,${sens})+eq(n,0)',setpts=N/FRAME_RATE/TB`) + ',scale=1000:-2';
const tmp = path.join(out, 'raw-%03d.png');
const r = spawnSync('ffmpeg', ['-y', '-i', video, '-vf', vf, '-vsync', 'vfr', tmp], { encoding: 'utf8' });
if (r.status !== 0) { console.error(r.stderr.split('\n').slice(-6).join('\n')); process.exit(1); }

let raw = fs.readdirSync(out).filter((f) => f.startsWith('raw-')).sort();
if (raw.length > max) { // نمونه‌برداری یکنواخت تا به سقف برسد (اولین و آخرین می‌مانند)
  const pick = new Set(Array.from({ length: max }, (_, i) => Math.round((i * (raw.length - 1)) / (max - 1))));
  raw.forEach((f, i) => { if (!pick.has(i)) fs.rmSync(path.join(out, f)); });
  raw = raw.filter((_, i) => pick.has(i));
}
const sharp = (await import('sharp')).default;
const names = [];
for (const [i, f] of raw.entries()) {
  const name = `${String(i + 1).padStart(2, '0')}.webp`;
  await sharp(path.join(out, f)).webp({ quality: 80 }).toFile(path.join(out, name));
  fs.rmSync(path.join(out, f)); names.push(name);
}
fs.writeFileSync(path.join(out, 'review.html'), `<!doctype html><meta charset="utf-8"><title>${code}</title><body dir="rtl" style="font-family:sans-serif;max-width:900px;margin:20px auto">` +
  `<h1>${code}: ${names.length} عکس</h1><p>عکس‌های بی‌ربط را پاک کنید (نام‌ها را عوض نکنید)، بعد در «استودیو راهنما» بارگذاری کنید. اطلاعات شخصی را آن‌جا تار کنید.</p>` +
  names.map((n) => `<h3>${n}</h3><img src="${n}" style="width:100%;border:1px solid #ccc">`).join(''));
console.log(`✅ ${names.length} عکس در ${out}/ ساخته شد.${names.length < 3 ? ' (کم است؛ --sens 0.03 یا --every 3 را امتحان کنید)' : ''}${names.length >= max ? ' (به سقف رسید؛ --max را بیشتر کنید)' : ''}`);
console.log('بعد: tools/guide-studio/index.html ← «چند عکس پشت‌سرهم».');
