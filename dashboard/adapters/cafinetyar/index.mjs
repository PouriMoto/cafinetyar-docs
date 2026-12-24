// تنها بخشی که از پروژه‌ی کافی‌نت‌یار خبر دارد (ساختار فیلدها، وضعیت کیفیت، بررسی لحن)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

export const SCHEMA_VERSION = 1;
export const QUALITIES = ['draft', 'verified-text', 'verified-visual'];
export const QUALITY_LABEL = { draft: '🔴 پیش‌نویس', 'verified-text': '🟡 تأییدشده (متنی)', 'verified-visual': '🟢 تأییدشده (تصویری)' };

// فیلدهای قابل‌ویرایش از رابط (بقیه‌ی فیلدها دست‌نخورده می‌مانند)
export const EDITABLE = {
  guides: { title: 's', seoTitle: 's', description: 's', quickAnswer: 's', priority: 'e:A,B,C', portal: 's', official: 's', timeNeeded: 's', difficulty: 's', delivery: 'e:remote,both,bandarabbas', peyk: 'b' },
  articles: { portal: 's', official: 's', title: 's', seoTitle: 's', description: 's', quickAnswer: 's', verified: 'b', updated: 's' },
  laws: { portal: 's', official: 's', title: 's', seoTitle: 's', description: 's', quickAnswer: 's', verified: 'b', updated: 's' },
};
export const FIELD_LABEL = {
  title: 'عنوان', verified: 'بازبینی و تأیید شده', updated: 'تاریخ به‌روزرسانی', seoTitle: 'عنوان سئو (تگ title)', description: 'توضیح کوتاه (متای گوگل)', quickAnswer: 'پاسخ کوتاه بالای صفحه (حداکثر ۴۰۰ نویسه)',
  priority: 'اولویت', portal: 'نام سامانه', official: 'آدرس رسمی سامانه', timeNeeded: 'زمان لازم', difficulty: 'سختی', delivery: 'روش ارائه', peyk: 'ارسال با پیک (بندرعباس)',
};
export const ENUM_LABEL = { delivery: { remote: 'آنلاین (سراسر ایران)', both: 'آنلاین + حضوری بندرعباس', bandarabbas: 'فقط حضوری بندرعباس' }, priority: { A: 'A (مهم)', B: 'B', C: 'C' } };

export function loaders(root) {
  const req = createRequire(path.join(root, 'package.json'));
  let yaml = null, sharp = null;
  try { yaml = req('js-yaml'); } catch { /* setup پیام می‌دهد */ }
  try { sharp = req('sharp'); } catch { /* ذخیره‌ی عکس بدون تبدیل */ }
  return { yaml, sharp };
}

let stepsOfFn = null;
export async function stepsOf(root, body) {
  if (!stepsOfFn) {
    const f = path.join(root, 'src', 'lib-steps.mjs');
    try { stepsOfFn = (await import(pathToFileURL(f).href)).stepsOf; } catch { stepsOfFn = () => []; }
  }
  return stepsOfFn(body);
}

// «لحن» را با خودِ ابزار پروژه می‌سنجد: راهنماهای هنوز اپراتوری فهرست می‌شوند
export function toneStatus(root) {
  return new Promise((resolve) => {
    const script = path.join(root, 'scripts', 'content-tool.mjs');
    if (!fs.existsSync(script)) return resolve(null);
    const p = spawn(process.execPath, [script, 'tone', '--list'], { cwd: root });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.on('error', () => resolve(null));
    p.on('close', () => {
      const pending = new Set();
      for (const l of out.split('\n')) { const m = /^\s+[ABC]\s+([A-Z]+-\d+)/.exec(l); if (m) pending.add(m[1]); }
      resolve(/کامل/.test(out) ? pending : null);
    });
  });
}
