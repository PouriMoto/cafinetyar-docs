// مسیرها، تنظیمات (بدون رمز) و رازها (توکن گیت‌هاب) — هرگز به مرورگر فرستاده نمی‌شود
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson, writeJson } from './util.mjs';

export const DASH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA = process.env.DASHBOARD_DATA ? path.resolve(process.env.DASHBOARD_DATA) : path.join(DASH, '.data');
fs.mkdirSync(DATA, { recursive: true });

export const config = readJson(path.join(DASH, 'dashboard.config.json'), {});
export const ROOT = process.env.DASHBOARD_ROOT ? path.resolve(process.env.DASHBOARD_ROOT) : path.resolve(DASH, config.projectRoot ?? '..');

const SETTINGS = path.join(DATA, 'settings.json');
const SECRETS = path.join(DATA, 'secrets.json');

const DEFAULTS = {
  chromiumPath: '',      // خالی = جای پیش‌فرضِ سراسری Playwright
  browsersPath: '',      // خالی = پوشه‌ی سراسری پیش‌فرض (PLAYWRIGHT_BROWSERS_PATH)
  mobileAccess: false,   // false = فقط همین کامپیوتر
  ai: { provider: 'manual', model: '', baseUrl: '', systemPrompt: '' },
  github: { repo: config.send?.defaultRepo ?? '', branch: config.send?.defaultBranch ?? 'main', mode: 'pr' },
};

export function getSettings() {
  const s = readJson(SETTINGS, {});
  return { ...DEFAULTS, ...s, ai: { ...DEFAULTS.ai, ...(s.ai ?? {}) }, github: { ...DEFAULTS.github, ...(s.github ?? {}) } };
}
export function saveSettings(patch) {
  const cur = getSettings();
  const next = { ...cur, ...patch, ai: { ...cur.ai, ...(patch.ai ?? {}) }, github: { ...cur.github, ...(patch.github ?? {}) } };
  next.chromiumPath = String(next.chromiumPath ?? '').trim();
  next.browsersPath = String(next.browsersPath ?? '').trim();
  next.mobileAccess = !!next.mobileAccess;
  next.ai.provider = ['anthropic', 'openai'].includes(next.ai.provider) ? next.ai.provider : 'manual';
  for (const k of ['model', 'baseUrl', 'systemPrompt']) next.ai[k] = String(next.ai[k] ?? '').trim().slice(0, k === 'systemPrompt' ? 6000 : 300);
  if (next.ai.baseUrl && !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(next.ai.baseUrl)) { const e = new Error('آدرس سرویس هوش مصنوعی باید https باشد'); e.status = 400; throw e; }
  next.github.repo = String(next.github.repo ?? '').trim();
  next.github.branch = String(next.github.branch ?? 'main').trim() || 'main';
  next.github.mode = next.github.mode === 'direct' ? 'direct' : 'pr';
  if (next.github.repo && !/^[\w.-]+\/[\w.-]+$/.test(next.github.repo)) {
    const e = new Error('نام مخزن باید به شکل «نام‌کاربری/نام‌مخزن» باشد، مثل pourimoto/cafinetyar-docs'); e.status = 400; throw e;
  }
  writeJson(SETTINGS, next);
  return next;
}

export function getSecrets() { return readJson(SECRETS, {}); }
export function saveSecrets(patch) {
  const next = { ...getSecrets(), ...patch };
  writeJson(SECRETS, next, 0o600);
  return next;
}

// متغیرهای محیطی برای اجرای ابزارهای مرورگری (shoot و ...)
export function browserEnv() {
  const s = getSettings();
  const env = {};
  if (s.chromiumPath) env.PLAYWRIGHT_CHROMIUM_PATH = s.chromiumPath;
  if (s.browsersPath) env.PLAYWRIGHT_BROWSERS_PATH = s.browsersPath;
  return env;
}
