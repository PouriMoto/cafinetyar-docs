// آزمون سرتاسری روی «کپی» پروژه (به فایل‌های واقعی دست نمی‌زند).   اجرا:  node --test dashboard/test/
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DASH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REAL = path.resolve(DASH, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cafi-e2e-'));
const PROJ = path.join(TMP, 'proj'), DATA = path.join(TMP, 'data');
const PORT = 4500 + Math.floor(Math.random() * 300), GHPORT = PORT + 400;
const BASE = `http://localhost:${PORT}`;
let server, gh, cookie = '';
const ghReq = [], remote = new Map();

const blobSha = (b) => crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])).digest('hex');
async function call(method, url, body, { raw, headers = {} } = {}) {
  const init = { method, headers: { 'x-requested-with': 'dashboard', cookie, ...headers } };
  if (raw !== undefined) { init.body = raw; init.headers['content-type'] = 'application/octet-stream'; }
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers['content-type'] = 'application/json'; }
  const r = await fetch(BASE + url, init); let j = null; try { j = await r.json(); } catch { /* */ }
  return { status: r.status, body: j, headers: r.headers };
}
const waitJob = async (id) => { for (let i = 0; i < 200; i++) { const j = (await call('GET', `/api/job/${id}`)).body; if (j.status !== 'running') return j; await new Promise((r) => setTimeout(r, 150)); } throw new Error('job timeout'); };
const GUIDE = 'src/content/guides/tax/TAX-011/index.md';       // لحن کامل
const PENDING = 'VEH-002';                                       // لحن اپراتوری

before(async () => {
  fs.mkdirSync(PROJ, { recursive: true }); fs.mkdirSync(DATA, { recursive: true });
  for (const d of ['src/content', 'src/data', 'src/lib-steps.mjs', 'tools', 'scripts', 'package.json', 'PROJECT.md', 'CHANGELOG.md']) fs.cpSync(path.join(REAL, d), path.join(PROJ, d), { recursive: true });
  fs.symlinkSync(path.join(REAL, 'node_modules'), path.join(PROJ, 'node_modules'), 'dir');
  spawnSync('git', ['init', '-q'], { cwd: PROJ });
  // کاربر آزمایشی
  const env = { ...process.env, DASHBOARD_ROOT: PROJ, DASHBOARD_DATA: DATA, DASH_PW: 'Test#Pass-2026' };
  assert.equal(spawnSync(process.execPath, [path.join(DASH, 'core/auth-cli.mjs'), 'set', '09120000001'], { env }).status, 0);
  // GitHub ساختگی
  for (const f of walk(path.join(PROJ, 'src/content'))) remote.set(path.relative(PROJ, f).split(path.sep).join('/'), blobSha(fs.readFileSync(f)));
  gh = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      const j = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      const u = req.url.split('?')[0]; const body = b ? JSON.parse(b) : null; ghReq.push([req.method, u, body]);
      if (u === '/user') return j({ login: 'tester' });
      if (u === '/repos/o/r') return j({ full_name: 'o/r', private: false, permissions: { push: true, admin: false }, default_branch: 'main' });
      if (u === '/repos/o/r/branches/main') return j({});
      if (u === '/repos/o/r/git/trees/main') return j({ sha: 't0', truncated: false, tree: [...remote].map(([path_, sha]) => ({ type: 'blob', path: path_, sha })) });
      if (u === '/repos/o/r/git/ref/heads/main') return j({ object: { sha: 'base0' } });
      if (u === '/repos/o/r/git/commits/base0') return j({ tree: { sha: 'tree0' } });
      if (u === '/repos/o/r/git/blobs' && req.method === 'POST') return j({ sha: blobSha(Buffer.from(body.content, 'base64')) });
      if (u === '/repos/o/r/git/trees') return j({ sha: 'tree1' });
      if (u === '/repos/o/r/git/commits') return j({ sha: 'commit1' });
      if (u === '/repos/o/r/git/refs') return j({});
      if (u === '/repos/o/r/pulls') return j({ html_url: 'https://github.com/o/r/pull/7', number: 7 });
      j({ message: 'not found' }, 404);
    });
  });
  await new Promise((r) => gh.listen(GHPORT, '127.0.0.1', r));
  server = spawn(process.execPath, [path.join(DASH, 'core/server.mjs'), '--no-open'], { env: { ...process.env, DASHBOARD_ROOT: PROJ, DASHBOARD_DATA: DATA, DASHBOARD_PORT: String(PORT), CAFI_GITHUB_API: `http://127.0.0.1:${GHPORT}` }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE + '/'); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
});
after(() => { server?.kill(); gh?.close(); fs.rmSync(TMP, { recursive: true, force: true }); });
function walk(d) { const o = []; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? o.push(...walk(p)) : o.push(p); } return o; }

test('ورود: شماره‌ی غیرمجاز و رمز غلط رد می‌شود، درست قبول', async () => {
  assert.equal((await call('GET', '/api/items')).status, 401);
  assert.equal((await call('POST', '/api/login', { mobile: '09129999999', password: 'x' })).status, 401);
  assert.equal((await call('POST', '/api/login', { mobile: '09120000001', password: 'bad' })).status, 401);
  const ok = await call('POST', '/api/login', { mobile: '۰۹۱۲۰۰۰۰۰۰۱', password: 'Test#Pass-2026' });
  assert.equal(ok.status, 200); cookie = ok.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('GET', '/api/me')).body.mobile, '0912***0001');
});
test('CSRF و مسیرهای ممنوع', async () => {
  const r = await fetch(BASE + '/api/rescan', { method: 'POST', headers: { cookie } }); assert.equal(r.status, 403);
  for (const p of ['src/content/../../package.json', 'public/../../etc/passwd', 'dashboard/.data/auth.json', '%2e%2e/x']) assert.equal((await call('GET', `/api/file?p=${p}`)).status, 403, p);
});
test('فهرست و تشخیص لحن', async () => {
  const { body } = await call('GET', '/api/items'); assert.ok(body.items.length >= 150);
  assert.equal(body.items.find((i) => i.code === 'TAX-011').tone, 'done'); assert.equal(body.items.find((i) => i.code === PENDING).tone, 'pending');
});
test('ذخیره‌ی بدون تغییر هیچ diff نمی‌سازد؛ تغییر فقط همان خط را عوض می‌کند', async () => {
  const f = path.join(PROJ, GUIDE); const before = fs.readFileSync(f, 'utf8');
  const g = (await call('GET', '/api/item/guides/TAX-011')).body;
  const same = Object.fromEntries(g.fields.map((x) => [x.key, x.value]));
  const r0 = await call('PUT', '/api/item/guides/TAX-011/fields', { fields: same }); assert.equal(r0.body.unchanged, true); assert.equal(fs.readFileSync(f, 'utf8'), before);
  const r1 = await call('PUT', '/api/item/guides/TAX-011/fields', { fields: { timeNeeded: 'آزمایش-۷' } }); assert.equal(r1.status, 200);
  const after_ = fs.readFileSync(f, 'utf8'); const a = before.split('\n'), b = after_.split('\n');
  assert.equal(a.length, b.length); assert.equal(a.filter((l, i) => l !== b[i]).length, 1); assert.match(after_, /^timeNeeded: "آزمایش-۷"$/m);
  assert.equal((await call('PUT', '/api/item/guides/TAX-011/fields', { fields: { official: 'ftp://x' } })).status, 400);
  assert.equal((await call('PUT', '/api/item/guides/TAX-011/fields', { fields: { code: 'X-001' } })).status, 400);
  const u = await call('POST', '/api/undo', { snapshotId: r1.body.snapshotId }); assert.equal(u.status, 200); assert.equal(fs.readFileSync(f, 'utf8'), before);
});
test('عکس مرحله: آپلود + تار کردن + اعتبارسنجی پروژه + بازگردانی', async () => {
  const sharp = (await import(path.join(REAL, 'node_modules/sharp/lib/index.js'))).default;
  const png = await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#3355aa' } }).png().toBuffer();
  const f = path.join(PROJ, GUIDE); const before = fs.readFileSync(f, 'utf8');
  const blur = encodeURIComponent(JSON.stringify([{ x: 0.1, y: 0.1, w: 0.3, h: 0.2 }]));
  const r = await call('POST', `/api/item/guides/TAX-011/step-image?n=2&alt=${encodeURIComponent('نمایی از مرحله ۲')}&blur=${blur}`, undefined, { raw: png });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const img = path.join(PROJ, 'src/content/guides/tax/TAX-011/steps/02.webp'); assert.ok(fs.existsSync(img));
  const meta = await sharp(img).metadata(); assert.equal(meta.format, 'webp'); assert.equal(meta.width, 1280);
  assert.match(fs.readFileSync(f, 'utf8'), /steps:\n {2}- n: 2\n {4}image: \.\/steps\/02\.webp/);
  const v = spawnSync(process.execPath, ['scripts/content-tool.mjs', 'validate'], { cwd: PROJ, encoding: 'utf8' }); assert.equal(v.status, 0, v.stdout + v.stderr);
  assert.equal((await call('GET', `/api/file?p=${encodeURIComponent('src/content/guides/tax/TAX-011/steps/02.webp')}`)).status, 200);
  assert.equal((await call('POST', '/api/item/guides/TAX-011/step-image?n=3&alt=x', undefined, { raw: png })).status, 400);      // alt کوتاه
  const u = await call('POST', '/api/undo', { snapshotId: r.body.snapshotId }); assert.equal(u.status, 200);
  assert.equal(fs.readFileSync(f, 'utf8'), before); assert.ok(!fs.existsSync(img));
});
test('وضعیت 🟡: فقط با لحن کامل؛ 🟢 نیاز به عکس دارد', async () => {
  assert.equal((await call('PUT', `/api/item/guides/${PENDING}/quality`, { value: 'verified-text' })).status, 409);
  assert.equal((await call('PUT', '/api/item/guides/TAX-011/quality', { value: 'verified-visual' })).status, 409);
  const ok = await call('PUT', '/api/item/guides/TAX-011/quality', { value: 'verified-text' }); assert.equal(ok.status, 200);
  assert.match(fs.readFileSync(path.join(PROJ, GUIDE), 'utf8'), /^quality: "verified-text"$/m);
});
test('دستور: بی‌خطر، تغییر فایل با بازگردانی، و اثر بیرونی بدون تأیید رد می‌شود', async () => {
  const j = await call('POST', '/api/run', { script: 'validate' }); assert.equal((await waitJob(j.body.id)).status, 'done');
  assert.equal((await call('POST', '/api/run', { script: 'rewrite' })).status, 409);
  assert.equal((await call('POST', '/api/run', { script: 'rm -rf' })).status, 404);
  assert.equal((await call('POST', '/api/run', { script: 'steps', params: { code: 'x; ls' } })).status, 400);
  const targets = path.join(PROJ, 'tools/shots/targets.json'); const before = fs.readFileSync(targets);
  fs.writeFileSync(targets, '{"viewport":{"width":1,"height":1},"guides":{}}');
  const t = await call('POST', '/api/run', { script: 'targets' }); const done = await waitJob(t.body.id);
  assert.ok(done.snapshotId); assert.ok(done.changed.includes('tools/shots/targets.json'), JSON.stringify(done.changed));
  await call('POST', '/api/undo', { snapshotId: done.snapshotId }); assert.equal(fs.readFileSync(targets, 'utf8'), '{"viewport":{"width":1,"height":1},"guides":{}}');
  fs.writeFileSync(targets, before);
});
test('پیوست: افزودن، فهرست، حذف', async () => {
  const add = await call('POST', '/api/item/guides/TAX-011/attachment?name=checklist.md&title=' + encodeURIComponent('چک‌لیست') + '&kind=checklist', undefined, { raw: Buffer.from('- [ ] مدرک ۱\n') });
  assert.equal(add.status, 200); assert.ok(fs.existsSync(path.join(PROJ, 'public/attachments/TAX-011/checklist.md')));
  assert.equal((await call('POST', '/api/item/guides/TAX-011/attachment?name=evil.exe', undefined, { raw: Buffer.from('x') })).status, 415);
  assert.equal((await call('GET', '/api/item/guides/TAX-011')).body.attachments.length, 1);
  assert.equal((await call('DELETE', '/api/item/guides/TAX-011/attachment?file=checklist.md')).status, 200);
  assert.ok(!fs.existsSync(path.join(PROJ, 'public/attachments/TAX-011/checklist.md')));
});
test('نکته و لینک بیرونی عکس: نوشتن، اعتبارسنجی پروژه، بازگردانی', async () => {
  const f = path.join(PROJ, GUIDE); const before = fs.readFileSync(f, 'utf8');
  const bad = (steps) => call('PUT', '/api/item/guides/TAX-011/steps', { steps });
  assert.equal((await bad([{ n: 2, imageUrl: 'http://example.com/a.png', alt: 'نمایی از سامانه' }])).status, 400);
  assert.equal((await bad([{ n: 2, imageUrl: 'https://example.com/a.png' }])).status, 400);
  assert.equal((await bad([{ n: 1, hint: { type: 'bad', text: 'نکته' } }])).status, 400);
  const r = await bad([{ n: 1, hint: { type: 'tip', text: 'نکته‌ی آزمایشی' } }, { n: 2, imageUrl: 'https://example.com/a.png', alt: 'نمایی از سامانه' }]); assert.equal(r.status, 200, JSON.stringify(r.body));
  const txt = fs.readFileSync(f, 'utf8'); assert.match(txt, /imageUrl: https:\/\/example\.com\/a\.png/); assert.match(txt, /type: tip/);
  const v = spawnSync(process.execPath, ['scripts/content-tool.mjs', 'validate'], { cwd: PROJ, encoding: 'utf8' }); assert.equal(v.status, 0, v.stdout + v.stderr);
  const g = (await call('GET', '/api/item/guides/TAX-011')).body; assert.equal(g.steps[0].hint.text, 'نکته‌ی آزمایشی'); assert.equal(g.steps[1].imageUrl, 'https://example.com/a.png');
  await call('POST', '/api/undo', { snapshotId: r.body.snapshotId }); assert.equal(fs.readFileSync(f, 'utf8'), before);
});
test('ضبط تصویر: ذخیره‌ی فوری، تشخیص تکراری، ثبت دسته‌ای، مرحله‌ی تازه، بازگردانی', async () => {
  const sharp = (await import(path.join(REAL, 'node_modules/sharp/lib/index.js'))).default;
  const noise = async (seed) => sharp({ create: { width: 900, height: 560, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 70 } } }).blur(seed ? 6 : 6).png().toBuffer();
  const N1 = await noise(0), N2 = await noise(1);
  const dist = (a, b) => { let x = BigInt('0x' + a) ^ BigInt('0x' + b), n = 0; while (x) { n += Number(x & 1n); x >>= 1n; } return n; };
  const cap = async (buf) => (await call('POST', '/api/item/guides/TAX-011/capture', undefined, { raw: buf })).body;
  const c1 = await cap(N1), c2 = await cap(N1), c3 = await cap(N2);
  for (const c of [c1, c2, c3]) { assert.match(c.rel, /^drafts\/shots\/TAX-011\/cap-.*\.webp$/); assert.ok(fs.existsSync(path.join(PROJ, c.rel))); }
  assert.equal(dist(c1.hash, c2.hash), 0, 'همان عکس باید تکراری شناخته شود');
  assert.ok(dist(c1.hash, c3.hash) > 6, 'دو عکس متفاوت نباید تکراری باشد');
  const hs = (await call('GET', '/api/item/guides/TAX-011/hashes')).body; assert.equal(hs.dupDistance, 6); assert.ok(hs.drafts[c1.rel]);
  const f = path.join(PROJ, GUIDE); const before = fs.readFileSync(f, 'utf8');
  assert.equal((await call('POST', '/api/item/guides/TAX-011/assign', { items: [{ rel: c1.rel, n: 2 }, { rel: c3.rel, n: 2 }] })).status, 400);                  // دو عکس برای یک مرحله
  assert.equal((await call('POST', '/api/item/guides/TAX-011/assign', { items: [{ rel: c1.rel, n: 1 }, { rel: c3.rel, n: 8 }] })).status, 409);                  // مرحله‌ی ۸ نیست
  assert.equal((await call('POST', '/api/item/guides/TAX-011/assign', { items: [{ rel: '../../etc/passwd', n: 1 }] })).status, 400);
  const ok = await call('POST', '/api/item/guides/TAX-011/assign', { items: [{ rel: c1.rel, n: 1 }, { rel: c3.rel, n: 8 }], addSteps: true }); assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.addedSteps, 2);
  const txt = fs.readFileSync(f, 'utf8');
  assert.match(txt, /^7\. ⚠️ متن این مرحله را بنویسید$/m); assert.match(txt, /^8\. ⚠️ متن این مرحله را بنویسید$/m);
  assert.match(txt, /- n: 1\n {4}image: \.\/steps\/01\.webp/); assert.match(txt, /- n: 8\n {4}image: \.\/steps\/08\.webp/);
  assert.ok(fs.existsSync(path.join(PROJ, 'src/content/guides/tax/TAX-011/steps/08.webp')));
  assert.ok(!fs.existsSync(path.join(PROJ, c1.rel)) && fs.existsSync(path.join(PROJ, c2.rel)), 'فقط عکس‌های ثبت‌شده پاک می‌شوند');
  const v = spawnSync(process.execPath, ['scripts/content-tool.mjs', 'validate'], { cwd: PROJ, encoding: 'utf8' }); assert.equal(v.status, 0, v.stdout + v.stderr);
  assert.equal((await call('PUT', '/api/item/guides/TAX-011/quality', { value: 'verified-visual' })).status, 409);         // مرحله‌ی بدون متن
  const u = await call('POST', '/api/undo', { snapshotId: ok.body.snapshotId }); assert.equal(u.status, 200);
  assert.equal(fs.readFileSync(f, 'utf8'), before); assert.ok(!fs.existsSync(path.join(PROJ, 'src/content/guides/tax/TAX-011/steps/08.webp')));
  assert.equal((await call('DELETE', `/api/draft?rel=${encodeURIComponent(c2.rel)}`)).status, 200); assert.ok(!fs.existsSync(path.join(PROJ, c2.rel)));
});
test('هدف‌های عکس خودکار: اعتبارسنجی و ذخیره', async () => {
  assert.equal((await call('PUT', '/api/targets/TAX-011', { guide: { steps: [{ n: 1, url: 'http://evil', alt: 'توضیح کافی هست' }] } })).status, 400);
  const r = await call('PUT', '/api/targets/TAX-011', { guide: { _title: 'x', steps: [{ n: 1, url: 'https://my.tax.gov.ir', alt: 'نمایی از سامانه مالیات' }] } }); assert.equal(r.status, 200);
  assert.equal(JSON.parse(fs.readFileSync(path.join(PROJ, 'tools/shots/targets.json'), 'utf8')).guides['TAX-011'].steps[0].waitFor, 'body');
});
test('گیت‌هاب: SHA بلاب مثل git، مقایسه، ارسال به‌صورت PR', async () => {
  const f = path.join(TMP, 'h.txt'); fs.writeFileSync(f, 'سلام\nجهان\n'); const real = spawnSync('git', ['hash-object', f], { encoding: 'utf8' }).stdout.trim();
  assert.equal(blobSha(fs.readFileSync(f)), real);
  assert.equal((await call('PUT', '/api/settings', { githubToken: 'not-a-token' })).status, 400);
  const s = await call('PUT', '/api/settings', { github: { repo: 'o/r', branch: 'main', mode: 'pr' }, githubToken: 'ghp_' + 'a'.repeat(36) }); assert.equal(s.status, 200); assert.equal(s.body.githubTokenSet, true); assert.ok(!JSON.stringify(s.body).includes('aaaaaaaa'));
  const st = await call('GET', '/api/github/status'); assert.equal(st.status, 200, JSON.stringify(st.body));
  assert.equal(st.body.login, 'tester'); assert.equal(st.body.canPush, true);
  const mine = st.body.mine.map((x) => x.path); assert.ok(mine.includes(GUIDE) && mine.includes('tools/shots/targets.json'), mine.join());
  const sent = await call('POST', '/api/github/send', { paths: [GUIDE], message: 'آزمایش', mode: 'pr' }); assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.equal(sent.body.url, 'https://github.com/o/r/pull/7'); assert.match(sent.body.branch, /^dashboard\/tester-\d{8}-\d{6}$/);
  const tree = ghReq.find((r) => r[1] === '/repos/o/r/git/trees' && r[0] === 'POST')[2]; assert.deepEqual(tree.tree.map((e) => e.path), [GUIDE]); assert.equal(tree.tree[0].sha, blobSha(fs.readFileSync(path.join(PROJ, GUIDE))));
  assert.ok(!(await call('GET', '/api/github/status')).body.mine.some((x) => x.path === GUIDE));       // دیگر «ارسال‌نشده» نیست
  assert.equal((await call('POST', '/api/github/send', { paths: ['package.json.evil'] })).status, 400);
});
test('فایل با پایان خط ویندوزی، با مخزن مقایسه‌ی درست دارد (CRLF ≠ تغییر)', async () => {
  const rel = 'src/content/laws'; const any = fs.readdirSync(path.join(PROJ, rel))[0]; const p = path.join(PROJ, rel, any);
  const lf = fs.readFileSync(p, 'utf8'); fs.writeFileSync(p, lf.replace(/\n/g, '\r\n'));
  const st = await call('GET', '/api/github/status'); assert.ok(![...st.body.mine, ...st.body.other].some((x) => x.path === `${rel}/${any}`));
});
test('تشخیص خودکار فایل تازه', async () => {
  const dir = path.join(PROJ, 'src/content/guides/tax/TAX-999'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.md'), '---\ntitle: "راهنمای آزمایشی تازه"\ncategory: "tax"\ncode: "TAX-999"\n---\n\n## مراحل\n\n1. یک\n');
  let found; for (let i = 0; i < 40 && !found; i++) { await new Promise((r) => setTimeout(r, 200)); found = (await call('GET', '/api/items?type=guides')).body.items.find((x) => x.code === 'TAX-999'); }
  assert.ok(found, 'فایل تازه تشخیص داده نشد'); assert.equal(found.flags.isNew, true);
});
