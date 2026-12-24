// آماده‌سازی: Playwright و کرومیوم را فقط اگر نیستند نصب می‌کند (اگر هستند، کاری نمی‌کند).
//   node core/setup.mjs            ← گزارش کامل
//   node core/setup.mjs --quiet    ← برای postinstall (هرگز npm install را خراب نمی‌کند)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { ROOT, getSettings } from './store.mjs';

const win = process.platform === 'win32';
const run = (cmd, args, env = {}) => spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', shell: win, env: { ...process.env, ...env } });

export function browserStatus() {
  const s = getSettings();
  const req = createRequire(path.join(ROOT, 'package.json'));
  const st = { playwright: false, configuredPath: s.chromiumPath || '', configuredExists: s.chromiumPath ? fs.existsSync(s.chromiumPath) : null, browsersPath: s.browsersPath || '', defaultPath: '', defaultExists: false, ffmpeg: !spawnSync('ffmpeg', ['-version'], { shell: win }).error && spawnSync('ffmpeg', ['-version'], { shell: win }).status === 0 };
  try {
    if (s.browsersPath) process.env.PLAYWRIGHT_BROWSERS_PATH = s.browsersPath; else delete process.env.PLAYWRIGHT_BROWSERS_PATH;
    const { chromium } = req('playwright');
    st.playwright = true;
    st.defaultPath = chromium.executablePath();
    st.defaultExists = !!st.defaultPath && fs.existsSync(st.defaultPath);
  } catch { /* playwright نصب نیست */ }
  const has = (m) => { try { req.resolve(m); return true; } catch { return false; } };
  const ver = (c) => spawnSync(c, ['--version'], { shell: win }).status === 0;
  st.node = process.versions.node;
  st.sharp = has('sharp'); st.yaml = has('js-yaml');
  st.python = ver(win ? 'python' : 'python3');
  st.ready = st.playwright && (st.configuredExists || st.defaultExists);
  return st;
}

export function ensure({ quiet = false } = {}) {
  const say = (m) => { if (!quiet) console.log(m); };
  let st = browserStatus();
  if (!st.playwright) {
    console.log('⏳ Playwright نصب نیست؛ در حال نصب (فقط همین یک بار)…');
    run('npm', ['install', '--save-dev', 'playwright']);
    st = browserStatus();
    if (!st.playwright) { console.log('⚠️ نصب Playwright انجام نشد. اینترنت را بررسی کنید و دوباره «npm run setup» را بزنید.'); return st; }
  } else say('✅ Playwright نصب است.');
  if (st.configuredExists) { say(`✅ کرومیوم از مسیر تنظیم‌شده استفاده می‌شود: ${st.configuredPath}`); return st; }
  if (st.configuredPath) console.log(`⚠️ مسیر کرومیوم در تنظیمات پیدا نشد (${st.configuredPath}). از مسیر سراسری استفاده می‌شود.`);
  if (st.defaultExists) { say(`✅ کرومیوم از قبل نصب است (${st.defaultPath}). دوباره نصب نمی‌شود.`); return st; }
  console.log('⏳ کرومیوم نصب نیست؛ در حال دانلود (حدود ۱۵۰ مگابایت، فقط یک بار)…');
  run('npx', ['playwright', 'install', 'chromium'], st.browsersPath ? { PLAYWRIGHT_BROWSERS_PATH: st.browsersPath } : {});
  st = browserStatus();
  console.log(st.ready ? '✅ کرومیوم آماده شد.' : '⚠️ دانلود کرومیوم کامل نشد. اینترنت/فیلترشکن را بررسی کنید و «npm run setup» را دوباره بزنید.');
  return st;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const quiet = process.argv.includes('--quiet');
  try {
    if (process.env.CI && !process.argv.includes('--force')) process.exit(0);      // در GitHub Actions مرورگر لازم نیست
    if (Number(process.versions.node.split('.')[0]) < 20) { console.log('⚠️ Node.js 20 یا بالاتر لازم است.'); process.exit(quiet ? 0 : 1); }
    if (!fs.existsSync(path.join(ROOT, 'package.json'))) process.exit(0);
    const st = ensure({ quiet });
    const rq = createRequire(path.join(ROOT, 'package.json'));
    for (const m of ['js-yaml', 'sharp']) { try { rq(m); } catch { console.log(`⚠️ بسته‌ی «${m}» نصب نیست؛ در پوشه‌ی پروژه یک‌بار «npm install» بزنید.`); } }
    if (!st.ffmpeg && !quiet) console.log('ℹ️ ffmpeg نصب نیست (فقط برای گرفتن عکس از فیلم لازم است). ویندوز: winget install ffmpeg');
  } catch (e) { console.log('⚠️ setup:', e.message); }
  process.exit(0);
}
