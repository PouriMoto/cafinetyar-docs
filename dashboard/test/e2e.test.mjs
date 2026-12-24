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
  assert.equal(a.length, b.length); assert.equal(a.filter((l, i) => l !== b[i] && !l.startsWith('updated:')).length, 1); assert.match(after_, /^timeNeeded: "آزمایش-۷"$/m);
  assert.equal((await call('PUT', '/api/item/guides/TAX-011/fields', { fields: { official: 'ftp://x' } })).status, 400);
  assert.equal((await call('PUT', '/api/item/guides/TAX-011/fields', { fields: { code: 'X-001' } })).status, 400);
  const u = await call('POST', '/api/undo', { snapshotId: r1.body.snapshotId }); assert.equal(u.status, 200); assert.equal(fs.readFileSync(f, 'utf8'), before);
});
test('عکس مرحله: آپلود + تار کردن + اعتبارسنجی پروژه + بازگردانی', async () => {
  const sharp = (await import('sharp')).default;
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
  const sharp = (await import('sharp')).default;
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

test('مرحله‌ها: ویرایش متن و جابه‌جایی همراه عکس و نکته', async () => {
  const url = '/api/item/guides/TAX-011', file = path.join(PROJ, GUIDE);
  const get = async () => (await call('GET', url)).body;
  await call('PUT', `${url}/steps`, { steps: [{ n: 1, hint: { type: 'tip', text: 'نکته‌ی آزمایشی' } }] });
  const before0 = await get(), orig = fs.readFileSync(file, 'utf8');
  assert.equal((await call('POST', `${url}/step-move`, { from: 1, to: 2 })).status, 200);
  const moved = await get();
  assert.equal(moved.steps[1].raw, before0.steps[0].raw);
  assert.equal(moved.steps[1].hint.text, 'نکته‌ی آزمایشی');
  await call('POST', `${url}/step-move`, { from: 2, to: 1 });
  assert.equal(fs.readFileSync(file, 'utf8'), orig);
  assert.equal((await call('POST', `${url}/step-text`, { n: 2, text: 'متن تازه‌ی مرحله' })).status, 200);
  assert.equal((await get()).steps[1].raw, 'متن تازه‌ی مرحله');
});

test('کادر، فلش و شماره روی عکس نقش می‌بندد', async () => {
  const { processImage } = await import('../core/media.mjs');
  const { default: sharp } = await import('sharp');
  const png = await sharp({ create: { width: 800, height: 500, channels: 3, background: '#ffffff' } }).png().toBuffer();
  const out = await processImage(png, { blur: [{ kind: 'box', x: 0.1, y: 0.1, w: 0.3, h: 0.3 }, { kind: 'arrow', x: 0.5, y: 0.5, x2: 0.8, y2: 0.8 }, { kind: 'num', x: 0.7, y: 0.2 }] });
  const { data, info } = await sharp(out.buf).raw().toBuffer({ resolveWithObject: true });
  const red = (x, y) => { const i = (y * info.width + x) * info.channels; return data[i] > 150 && data[i + 1] < 120; };
  assert.ok(red(80, 150), 'کادر');
  assert.ok(red(520, 325), 'فلش');
  assert.ok(red(548, 100), 'شماره');
});

test('تاریخ به‌روزرسانی با ذخیره، خودکار امروز (شمسی) می‌شود', async () => {
  const { jalaliToday } = await import('../core/content.mjs');
  assert.equal(jalaliToday(new Date('2026-12-22T10:00:00Z')), '۱۴۰۵/۱۰/۰۱');
  await call('PUT', '/api/item/guides/TAX-011/fields', { fields: { description: 'توضیح تازه برای آزمون تاریخ' } });
  const r = await call('GET', '/api/item/guides/TAX-011');
  assert.ok(JSON.stringify(r).includes(jalaliToday()));
});

test('بارگذاری MP4 و ذخیره‌ی لینک مرجع', async () => {
  const bad = await call('POST', '/api/item/guides/TAX-011/video-public', undefined, { raw: Buffer.from('not a video file') });
  assert.equal(bad.status, 415);
  const ok = await call('POST', '/api/item/guides/TAX-011/video-public', undefined, { raw: Buffer.from('\0\0\0\x18ftypmp42\0\0\0\0') });
  assert.equal(ok.body.src, '/videos/TAX-011.mp4');
  assert.ok(fs.existsSync(path.join(PROJ, 'public/videos/TAX-011.mp4')));
  await call('PUT', '/api/item/guides/TAX-011/links', { links: [{ url: 'https://example.com', note: 'مرجع' }] });
  assert.equal((await call('GET', '/api/item/guides/TAX-011/links')).body.links.length, 1);
  assert.equal((await call('PUT', '/api/item/guides/TAX-011/links', { links: [{ url: 'javascript:1' }] })).status, 400);
});

test('چک‌لیست: ذخیره، گزارش و لوگو', async () => {
  await call('PUT', '/api/checklist', { results: { s1a: { s: 'bad', note: 'آزمون' }, '../x': { s: 'ok' } } });
  const r = await call('GET', '/api/checklist');
  assert.deepEqual(Object.keys(r.body.results), ['s1a']);
  assert.ok(Array.isArray((await call('POST', '/api/checklist/report')).body.errors));
  assert.equal((await fetch(BASE + '/logo.svg')).headers.get('content-type'), 'image/svg+xml');
});

// ---------- ۰.۳۲.۱: امنیت و درستی ----------
test('کد مورد نمی‌تواند از پوشه بیرون بزند (path traversal)', async () => {
  const a = await call('POST', '/api/item/guides/..%2F..%2Fsrc%2Fdata/attachment?name=evil.md', undefined, { raw: Buffer.from('x') });
  assert.equal(a.status, 400);
  assert.ok(!fs.existsSync(path.join(PROJ, 'src/data/evil.md')));
  const v = await call('POST', '/api/item/guides/..%2F..%2Fescaped/video-upload?name=a.mp4', undefined, { raw: Buffer.from('x') });
  assert.equal(v.status, 400);
  assert.equal((await call('GET', '/api/item/guides/%E0')).status, 400);
});

test('لینک داخلی با نشانی IPv6 هم رد می‌شود', async () => {
  for (const url of ['http://[::ffff:127.0.0.1]/', 'http://[::ffff:169.254.169.254]/', 'http://127.0.0.1/']) {
    assert.equal((await call('POST', '/api/probe-image', { url })).status, 400, url);
  }
});

test('سه عکس هم‌زمان برای سه مرحله: هر سه ثبت می‌شوند', async () => {
  const { createRequire } = await import('node:module');
  const sharp = createRequire(path.join(PROJ, 'package.json'))('sharp');
  const png = await sharp({ create: { width: 320, height: 200, channels: 3, background: '#123456' } }).png().toBuffer();
  const all = (await call('GET', '/api/items?type=guides')).body.items;
  const code = all.find((g) => g.steps.total >= 3 && !g.steps.withImage && !['TAX-011', PENDING].includes(g.code)).code;
  const rs = await Promise.all([1, 2, 3].map((n) => call('POST', `/api/item/guides/${code}/step-image?n=${n}&alt=abcd`, undefined, { raw: png })));
  assert.deepEqual(rs.map((r) => r.status), [200, 200, 200]);
  const item = (await call('GET', `/api/item/guides/${code}`)).body;
  assert.equal(item.steps.filter((s) => s.image).length, 3);
});

test('تاریخ شمسی به ISO و JSON-LD امن', async () => {
  const { toIsoDate } = await import('../../src/lib-date.mjs');
  assert.equal(toIsoDate('۱۴۰۵/۰۹/۲۱'), '2026-12-12');
  assert.equal(toIsoDate('1405/10/01'), '2026-12-22');
  assert.equal(toIsoDate('۱۴۰۳/۱۲/۳۰'), '2025-03-20');
  assert.equal(toIsoDate('2026-01-05'), '2026-01-05');
  assert.equal(toIsoDate(''), undefined);
});

// ---------- ۰.۳۳.۰ ----------
test('آدرس سامانه ذخیره می‌شود، https می‌گیرد و به رابط برمی‌گردد', async () => {
  assert.equal((await call('PUT', '/api/item/guides/TAX-011/fields', { fields: { official: 'my.tax.gov.ir' } })).status, 200);
  assert.equal((await call('GET', '/api/item/guides/TAX-011')).body.official, 'https://my.tax.gov.ir');
});

export const made = {};
test('ساخت مورد تازه و واردکردن فایل قدیمی ناقص (راهنما، مقاله، قانون)', async () => {
  const old = '---\ntitle: "فایل قدیمی"\ncategory: ""\ncode: ""\nupdated: 2025-01-01\nportal:\nquickAnswer: "' + 'پ'.repeat(600) + '"\n---\n\n## تعداد مراحل\n1. ورود\n![x](./no.webp)\n';
  for (const [type, category] of [['guides', 'tax'], ['articles', 'tax'], ['laws', 'civil']]) {
    const r = await call('POST', '/api/studio/create', { type, category, markdown: old });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    made[type] = r.body.code;
    const d = (await call('GET', `/api/item/${type}/${r.body.code}`)).body;
    assert.equal(d.errors.length, 0);
    assert.ok(!d.bodyText.includes('no.webp') && d.quickAnswer.length <= 420);
  }
  assert.equal((await call('POST', '/api/studio/create', { type: 'guides', title: 'بدون دسته' })).status, 400);
});

test('افزودن و حذف مرحله؛ عکس‌ها و نکته‌ها جابه‌جا نمی‌شوند', async () => {
  const code = made.guides, get = async () => (await call('GET', `/api/item/guides/${code}`)).body;
  const sharp = (await import('sharp')).default;
  const png = (c) => sharp({ create: { width: 400, height: 300, channels: 3, background: c } }).png().toBuffer();
  for (const t of ['مرحله‌ی دوم', 'مرحله‌ی سوم']) assert.equal((await call('POST', `/api/item/guides/${code}/step-add`, { text: t })).status, 200);
  const n0 = (await get()).steps.length;
  await call('POST', `/api/item/guides/${code}/step-image?n=${n0}&alt=abcd`, undefined, { raw: await png('#ff0000') });
  assert.equal((await call('POST', `/api/item/guides/${code}/step-delete`, { n: n0 - 1 })).status, 200);
  const d = await get();
  assert.equal(d.steps.length, n0 - 1);
  assert.equal(d.steps.at(-1).text, 'مرحله‌ی سوم');
  assert.match(d.steps.at(-1).image, new RegExp(`0${n0 - 1}\\.webp$`));
});

test('برش عکس، متن و نکته همراه عکس ضبط‌شده', async () => {
  const code = made.guides;
  const sharp = (await import('sharp')).default;
  const png = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#0a0' } }).png().toBuffer();
  const cap = (await call('POST', `/api/item/guides/${code}/capture`, undefined, { raw: png })).body;
  const r = await call('POST', `/api/item/guides/${code}/assign`, { items: [{ rel: cap.rel, n: 1, blur: [{ kind: 'crop', x: 0, y: 0, w: 0.5, h: 0.5 }], text: 'وارد سامانه شوید', hint: { type: 'danger', text: 'رمز را به کسی ندهید' } }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const s = (await call('GET', `/api/item/guides/${code}`)).body.steps[0];
  assert.equal(s.text, 'وارد سامانه شوید');
  assert.equal(s.hint.type, 'danger');
  const buf = await call('GET', s.preview, undefined, { binary: true });
  assert.ok(buf.status === 200);
});

test('هوش مصنوعی دستی: پرامپت، خواندن پاسخ، اعمال به‌صورت پیش‌نویس', async () => {
  const code = made.articles;
  const p = await call('POST', '/api/ai/prompt', { type: 'articles', code, mode: 'enrich' });
  assert.ok(p.body.user.includes('JSON') && p.body.system.length > 50);
  const answer = '```json\n' + JSON.stringify({ title: 'عنوان تازه', quickAnswer: 'جواب', body: `## معرفی\n\n${'متن کامل '.repeat(20)}`, faq: [{ q: 'چرا؟', a: 'چون' }] }) + '\n```';
  const parsed = (await call('POST', '/api/ai/parse', { text: answer })).body.result;
  assert.equal((await call('POST', `/api/item/articles/${code}/ai-apply`, { result: parsed })).status, 200);
  const d = (await call('GET', `/api/item/articles/${code}`)).body;
  assert.equal(d.title, 'عنوان تازه'); assert.equal(d.quality, 'draft');
  assert.equal((await call('POST', '/api/ai/generate', { type: 'articles', code, mode: 'enrich' })).status, 400);
});

test('کلید هوش مصنوعی به مرورگر برنمی‌گردد و با عوض‌شدن مقصد پاک می‌شود', async () => {
  await call('PUT', '/api/settings', { ai: { provider: 'anthropic' }, aiKey: 'sk-test-SECRET' });
  const m = (await call('GET', '/api/studio/meta')).body;
  assert.equal(m.ai.keySet, true);
  assert.ok(!JSON.stringify([m, (await call('GET', '/api/settings')).body]).includes('SECRET'));
  await call('PUT', '/api/settings', { ai: { provider: 'openai', baseUrl: 'https://example.com/v1' } });
  assert.equal((await call('GET', '/api/studio/meta')).body.ai.keySet, false);
  assert.equal((await call('PUT', '/api/settings', { ai: { baseUrl: 'http://10.0.0.1/v1' } })).status, 400);
});

test('تاریخ ویدیو با گیومه نوشته می‌شود (بدون آن ساخت سایت خطا می‌داد)', async () => {
  assert.equal((await call('PUT', `/api/item/laws/${made.laws}/video`, { video: { provider: 'aparat', id: 'abc12', title: 'فیلم', uploaded: '2026-12-01' } })).status, 200);
  assert.match(fs.readFileSync(path.join(PROJ, `src/content/laws/${made.laws}.md`), 'utf8'), /uploaded: "2026-12-01"/);
});

test('لحن: پرسش‌های ذخیره‌شده با قالب JSON داشبورد شمرده می‌شوند', async () => {
  const src = fs.readFileSync(new URL('../../scripts/content-tool.mjs', import.meta.url), 'utf8');
  assert.match(src, /const inline = raw\.match/);
});

test('هوش مصنوعی: بخش پرسش‌ها از متن جدا می‌شود و پاسخ بخشی پذیرفته می‌شود', async () => {
  const { parseAnswer, splitFaq } = await import('../core/ai.mjs');
  const md = '## معرفی\nمتن\n\n## پرسش‌های متداول\n\n### هزینه دارد؟\nخیر.\n\n## مراحل انجام کار\n\n1. ورود';
  const x = splitFaq(md);
  assert.ok(!x.body.includes('متداول') && x.body.includes('مراحل'));
  assert.deepEqual(x.faq, [{ q: 'هزینه دارد؟', a: 'خیر.' }]);
  assert.equal(parseAnswer('{"faq":[{"q":"a","a":"b"}]}', 'faq').faq.length, 1);
  assert.equal(parseAnswer(JSON.stringify({ body: md }), 'enrich').faq.length, 1);
});
