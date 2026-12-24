// ابزارهای کوچک مشترک
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const sha1 = (buf) => crypto.createHash('sha1').update(buf).digest('hex');
export const rid = (n = 6) => crypto.randomBytes(n).toString('hex');
export const nowIso = () => new Date().toISOString();

// نوشتن اتمی: اول فایل موقت، بعد rename (خاموشی ناگهانی فایل نیمه‌نوشته نمی‌سازد)
export function writeAtomic(file, data, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${rid(3)}.tmp`;
  fs.writeFileSync(tmp, data, mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}

export function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
export function writeJson(file, obj, mode) { writeAtomic(file, JSON.stringify(obj, null, 2), mode); }

// مسیر نسبی را فقط داخل ریشه می‌پذیرد (جلوگیری از path traversal)
export function inside(root, rel) {
  const abs = path.resolve(root, String(rel).replace(/^[/\\]+/, ''));
  const r = path.resolve(root);
  if (abs !== r && !abs.startsWith(r + path.sep)) throw httpError(400, 'مسیر نامعتبر است');
  return abs;
}
export const toPosix = (p) => p.split(path.sep).join('/');

export function httpError(status, message) { const e = new Error(message); e.status = status; return e; }

// ۰۹۱۷... / +98917... / ۰۰۹۸... همه به 09... تبدیل می‌شوند
export function normalizeMobile(input) {
  let s = String(input ?? '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^\d+]/g, '');
  s = s.replace(/^\+/, '').replace(/^0098/, '98');
  if (/^98\d{10}$/.test(s)) s = '0' + s.slice(2);
  if (/^9\d{9}$/.test(s)) s = '0' + s;
  return /^09\d{9}$/.test(s) ? s : '';
}
export const maskMobile = (m) => (m ? `${m.slice(0, 4)}***${m.slice(-4)}` : '');

export function walk(dir, { skip = [], filter } = {}) {
  const out = [];
  const go = (d) => {
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (skip.includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) go(p);
      else if (!filter || filter(p)) out.push(p);
    }
  };
  go(dir);
  return out;
}

export const safeName = (s) => String(s).normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, '-').slice(0, 80);
