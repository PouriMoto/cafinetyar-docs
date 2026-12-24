// نشست ۱۹D: عکس خودکار از صفحه‌های عمومی سامانه‌ها برای مرحله‌های راهنما.
//   npm run shoot -- --list             فهرست راهنماها و مرحله‌های تعریف‌شده
//   npm run shoot -- --check            فقط درستی فایل targets.json را بررسی می‌کند (بدون اینترنت)
//   npm run shoot -- TAX-001            عکس همه مرحله‌های TAX-001
//   npm run shoot -- TAX-001 --mobile   همان، با اندازه موبایل
//   npm run shoot -- --all              همه راهنماهای enabled
// خروجی: drafts/shots/<کد>/step-NN.webp + steps.yml (تکه آماده فرانت‌مَتر) + review.html (مرور سریع) + meta.json
// قواعد ایمنی: فقط صفحه عمومی. صفحه‌ای که فیلد رمز عبور یا کپچا دارد عکس گرفته نمی‌شود (دستی بگیرید).
// همه فیلدها و رقم‌های بلند (کد ملی، موبایل، شناسه) قبل از عکس تار می‌شوند.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const codes = args.filter((a) => !a.startsWith('--')).map((a) => a.toUpperCase());
const TARGETS = 'tools/shots/targets.json';
const OUT = 'drafts/shots';

const cfg = JSON.parse(fs.readFileSync(TARGETS, 'utf8'));
const guides = cfg.guides ?? {};

// --- بررسی فایل تنظیم ---
function check() {
  const errs = [];
  for (const [code, g] of Object.entries(guides)) {
    if (!/^[A-Z]{2,5}-\d{3}$/.test(code) && !code.startsWith('EXAMPLE')) errs.push(`${code}: کد راهنما شکل درست ندارد (مثل TAX-001)`);
    if (!Array.isArray(g.steps) || !g.steps.length) errs.push(`${code}: steps خالی است`);
    const seen = new Set();
    for (const [i, s] of (g.steps ?? []).entries()) {
      const where = `${code} مرحله #${i + 1}`;
      if (!s.url || !/^(https:\/\/|http:\/\/localhost)/.test(s.url)) errs.push(`${where}: url باید با https:// شروع شود`);
      if (!s.alt || s.alt.length < 8) errs.push(`${where}: alt لازم است (توضیح کوتاه برای کسی که عکس را نمی‌بیند)`);
      if (!Number.isInteger(s.n) || s.n < 1) errs.push(`${where}: n (شماره مرحله در راهنما) لازم است`);
      if (seen.has(s.n)) errs.push(`${where}: n=${s.n} تکراری است`);
      seen.add(s.n);
      if (s.hint && !['tip', 'danger'].includes(s.hint.type)) errs.push(`${where}: hint.type فقط tip یا danger`);
    }
  }
  return errs;
}

if (flag('--list')) {
  for (const [code, g] of Object.entries(guides)) console.log(`${g.enabled === false ? '⚪' : '🟢'} ${code}  ${g.steps?.length ?? 0} مرحله`);
  process.exit(0);
}
const errs = check();
if (flag('--check')) {
  if (errs.length) { console.error('❌ مشکل در targets.json:\n - ' + errs.join('\n - ')); process.exit(1); }
  console.log(`✅ targets.json درست است (${Object.keys(guides).length} راهنما)`); process.exit(0);
}
if (errs.length) { console.error('❌ ابتدا targets.json را درست کنید:\n - ' + errs.join('\n - ')); process.exit(1); }

let pw;
try { pw = await import('playwright'); } catch {
  console.error('Playwright نصب نیست. یک‌بار این دو دستور را بزنید:\n  npm i -D playwright\n  npx playwright install chromium'); process.exit(1);
}

const todo = flag('--all') ? Object.keys(guides).filter((c) => guides[c].enabled !== false) : codes;
if (!todo.length) { console.error('کد راهنما بدهید (مثل: npm run shoot -- TAX-001) یا --all'); process.exit(1); }
for (const c of todo) if (!guides[c]) { console.error(`راهنمای ${c} در targets.json نیست`); process.exit(1); }

const mobile = flag('--mobile');
const vp = mobile ? { width: 400, height: 800 } : (cfg.viewport ?? { width: 1280, height: 760 });
const manual = process.argv.includes('--manual'); // مرورگر دیده می‌شود تا کپچا/پیامک را خودتان حل کنید
const launch = { headless: !manual };
if (process.env.PLAYWRIGHT_CHROMIUM_PATH) launch.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const browser = await pw.chromium.launch(launch);
const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1.5, locale: 'fa-IR', timezoneId: 'Asia/Tehran', isMobile: mobile, hasTouch: mobile });
const page = await ctx.newPage();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// حالت دستی: دکمه‌ی شناور؛ بعد از هر بارگذاری صفحه دوباره ساخته می‌شود
async function waitHuman() {
  const until = Date.now() + 10 * 60000;
  console.log('\n⏳ در مرورگر بازشده ورود/کپچا/پیامک را انجام دهید، به صفحه‌ی موردنظر بروید و «عکس بگیر» را بزنید');
  while (Date.now() < until) {
    const act = await page.evaluate(() => {
      if (!document.getElementById('__go')) {
        const box = document.createElement('div'); box.id = '__go'; box.style.cssText = 'position:fixed;bottom:12px;left:12px;z-index:2147483647;display:flex;gap:8px';
        for (const [v, t] of [['shot', 'عکس بگیر'], ['skip', 'رد کردن']]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.style.cssText = 'padding:12px 18px;border:0;border-radius:10px;color:#fff;font:700 15px sans-serif;background:' + (v === 'shot' ? '#1e40af' : '#64748b'); b.onclick = () => { box.dataset.act = v; }; box.append(b); }
        document.body.append(box);
      }
      return document.getElementById('__go').dataset.act ?? '';
    }).catch(() => '');
    if (act) { await page.evaluate(() => document.getElementById('__go')?.remove()); return act === 'shot'; }
    await sleep(700);
  }
  return false;
}

// تار کردن فیلدها و رقم‌های بلند + برداشتن موارد مزاحم + کادر شماره‌دار
async function prepare(step) {
  await page.evaluate(({ hide, highlight, n }) => {
    const css = document.createElement('style');
    css.textContent = `input,textarea,select{filter:blur(7px)!important} ${hide.map((h) => `${h}{display:none!important}`).join('\n')}
      *{animation:none!important;transition:none!important;caret-color:transparent!important}
      .__hl{outline:4px solid #e11d48!important;outline-offset:4px!important;border-radius:10px!important;position:relative}
      .__badge{position:absolute;z-index:99999;background:#e11d48;color:#fff;font:700 16px/26px sans-serif;width:28px;height:28px;border-radius:50%;text-align:center}`;
    document.head.appendChild(css);
    // رقم‌های ۷ تا ۱۹ رقمی (فارسی یا لاتین) در متن صفحه → نقطه‌چین
    const digits = /[0-9۰-۹٠-٩]{7,19}/g;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
    for (const t of nodes) if (digits.test(t.nodeValue)) t.nodeValue = t.nodeValue.replace(digits, '••••••••');
    highlight.forEach((sel, i) => {
      document.querySelectorAll(sel).forEach((el) => {
        el.classList.add('__hl');
        const r = el.getBoundingClientRect();
        const b = document.createElement('i'); b.className = '__badge'; b.textContent = highlight.length > 1 ? String(i + 1) : String(n);
        b.style.cssText += `top:${r.top + scrollY - 14}px;left:${r.left + scrollX - 14}px;position:absolute`;
        document.body.appendChild(b);
      });
    });
  }, { hide: step.hide ?? [], highlight: step.highlight ?? [], n: step.n });
}

let failed = 0;
for (const code of todo) {
  const g = guides[code];
  const dir = path.join(OUT, code);
  fs.mkdirSync(dir, { recursive: true });
  const rows = []; const meta = [];
  for (const s of g.steps) {
    const file = `step-${String(s.n).padStart(2, '0')}.webp`;
    process.stdout.write(`• ${code} مرحله ${s.n}: ${s.url} … `);
    try {
      await page.goto(s.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      if (s.waitFor) await page.waitForSelector(s.waitFor, { timeout: 10000 });
      const blocked = await page.evaluate(() => !!document.querySelector('input[type=password], img[src*=captcha i], [class*=captcha i], iframe[src*=recaptcha]'));
      if (manual) { if (!await waitHuman()) { console.log('⏭️  رد شد'); continue; } }
      else if (blocked) { console.log('⏭️  رمز عبور/کپچا دارد؛ «عکس خودکار با حل دستی» را اجرا کنید'); failed++; continue; }
      if (s.click && !manual) { await page.click(s.click, { timeout: 5000 }); await sleep(600); }
      await sleep(s.delay ?? 500);
      await prepare(s);
      const shotOpts = { type: 'png', fullPage: !!s.fullPage };
      let buf;
      if (s.crop) { const el = await page.waitForSelector(s.crop, { timeout: 5000 }); buf = await el.screenshot({ type: 'png' }); }
      else buf = await page.screenshot(shotOpts);
      const out = await sharp(buf).resize({ width: mobile ? 800 : 1200, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
      fs.writeFileSync(path.join(dir, file), out);
      rows.push({ ...s, file, kb: Math.round(out.length / 1024) });
      meta.push({ n: s.n, url: s.url, capturedAt: new Date().toISOString(), viewport: vp });
      console.log(`✅ ${Math.round(out.length / 1024)}KB`);
    } catch (e) { console.log(`❌ ${String(e.message).split('\n')[0]}`); failed++; }
    await sleep(1500); // ملایم باشیم؛ به سامانه فشار نیاوریم
  }
  // تکه فرانت‌مَتر
  const yml = ['steps:'];
  for (const r of rows) {
    yml.push(`  - n: ${r.n}`, `    image: "./steps/${String(r.n).padStart(2, '0')}.webp"`, `    alt: ${JSON.stringify(r.alt)}`);
    if (r.hint) yml.push('    hint:', `      type: ${r.hint.type}`, `      text: ${JSON.stringify(r.hint.text)}`);
  }
  fs.writeFileSync(path.join(dir, 'steps.yml'), yml.join('\n') + '\n');
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
  fs.writeFileSync(path.join(dir, 'review.html'), `<!doctype html><meta charset="utf-8"><title>${code}</title><body dir="rtl" style="font-family:sans-serif;max-width:900px;margin:20px auto;padding:0 12px"><h1>${code}</h1>` +
    rows.map((r) => `<h3>مرحله ${r.n} <small>(${r.kb}KB)</small></h3><img src="${r.file}" style="width:100%;border:1px solid #ccc"><p>${esc(r.alt)}</p>${r.hint ? `<p>${r.hint.type === 'danger' ? '⚠️' : '💡'} ${esc(r.hint.text)}</p>` : ''}<p style="color:#888;direction:ltr">${esc(r.url)}</p>`).join('') +
    '<p style="color:#b00"><b>پیش از انتشار:</b> هر عکس را ببینید؛ اگر اطلاعات شخصی یا لوگوی ناخواسته دارد، کنار بگذارید.</p>');
  console.log(`\n📁 ${dir}/  ← review.html را باز کنید؛ عکس‌ها را به پوشه steps راهنما ببرید و محتوای steps.yml را در فرانت‌مَتر بچسبانید.\n`);
}
await browser.close();
process.exit(failed ? 2 : 0);
