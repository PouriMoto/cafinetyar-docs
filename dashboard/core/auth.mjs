// ورود با شماره موبایل مجاز + رمز عبور. رمزها فقط به‌صورت هش (scrypt + salt) ذخیره می‌شوند.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA } from './store.mjs';
import { readJson, writeJson, normalizeMobile, httpError, nowIso } from './util.mjs';

const FILE = path.join(DATA, 'auth.json');
const SESSION_MS = 7 * 24 * 3600 * 1000;
const sessions = new Map();     // token -> { mobile, exp }
const attempts = new Map();     // key -> { fails, until }

const hashPw = (pw, saltHex) => crypto.scryptSync(String(pw), Buffer.from(saltHex, 'hex'), 64).toString('hex');
const eq = (a, b) => { const x = Buffer.from(a, 'hex'), y = Buffer.from(b, 'hex'); return x.length === y.length && crypto.timingSafeEqual(x, y); };

export function loadUsers() { return readJson(FILE, { version: 1, users: [] }); }
export const hasUsers = () => loadUsers().users.length > 0;

export function setPassword(mobile, password, { initial = false } = {}) {
  const m = normalizeMobile(mobile);
  if (!m) throw httpError(400, 'شماره موبایل درست نیست');
  const db = loadUsers();
  const salt = crypto.randomBytes(16).toString('hex');
  const rec = { mobile: m, salt, hash: hashPw(password, salt), changedAt: nowIso(), initial };
  const i = db.users.findIndex((u) => u.mobile === m);
  if (i >= 0) db.users[i] = { ...db.users[i], ...rec }; else db.users.push(rec);
  writeJson(FILE, db, 0o600);
}

function throttleKey(ip, mobile) { return `${ip}|${mobile || '-'}`; }
function checkThrottle(key) {
  const a = attempts.get(key);
  if (a && a.until > Date.now()) {
    const min = Math.ceil((a.until - Date.now()) / 60000);
    throw httpError(429, `تلاش‌های ناموفق زیاد بود. حدود ${min} دقیقه‌ی دیگر دوباره امتحان کنید.`);
  }
}

export function login(mobileRaw, password, ip) {
  const mobile = normalizeMobile(mobileRaw);
  const key = throttleKey(ip, mobile);
  checkThrottle(key);
  const generic = () => {
    const a = attempts.get(key) ?? { fails: 0, until: 0 };
    a.fails += 1;
    if (a.fails >= 5) { a.until = Date.now() + 15 * 60000; a.fails = 0; }
    attempts.set(key, a);
    return httpError(401, 'شماره موبایل یا رمز عبور درست نیست');   // عمداً نمی‌گوییم کدام
  };
  const u = mobile && loadUsers().users.find((x) => x.mobile === mobile);
  // حتی اگر شماره مجاز نباشد، یک هش می‌سازیم تا زمان پاسخ فرقی نکند
  const salt = u?.salt ?? '00'.repeat(16);
  const h = hashPw(password ?? '', salt);
  if (!u || !eq(h, u.hash)) throw generic();
  attempts.delete(key);
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { mobile, exp: Date.now() + SESSION_MS });
  return { token, mobile, maxAge: SESSION_MS / 1000 };
}

export function sessionFrom(req) {
  const m = /(?:^|;\s*)cd_sid=([a-f0-9]{64})/.exec(req.headers.cookie ?? '');
  if (!m) return null;
  const s = sessions.get(m[1]);
  if (!s) return null;
  if (s.exp < Date.now()) { sessions.delete(m[1]); return null; }
  s.exp = Date.now() + SESSION_MS;    // نشست کشویی
  return { token: m[1], mobile: s.mobile };
}
export const isInitial = (mobile) => !!loadUsers().users.find((u) => u.mobile === mobile)?.initial;
export function logout(token) { sessions.delete(token); }

export function changePassword(mobile, current, next) {
  const db = loadUsers();
  const u = db.users.find((x) => x.mobile === mobile);
  if (!u || !eq(hashPw(current ?? '', u.salt), u.hash)) throw httpError(401, 'رمز فعلی درست نیست');
  const n = String(next ?? '');
  if (n.length < 8) throw httpError(400, 'رمز تازه باید حداقل ۸ نویسه باشد');
  if (n === current) throw httpError(400, 'رمز تازه باید با رمز فعلی فرق داشته باشد');
  if (/^(.)\1+$/.test(n) || /^(0123456789|12345678|qwertyui)/i.test(n)) throw httpError(400, 'رمز تازه خیلی ساده است');
  setPassword(mobile, n, { initial: false });
  // بقیه‌ی نشست‌های همین شماره بسته شود
  for (const [t, s] of sessions) if (s.mobile === mobile) sessions.delete(t);
}
