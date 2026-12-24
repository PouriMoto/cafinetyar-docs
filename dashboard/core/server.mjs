// سرور محلی داشبورد (فقط Node.js؛ بدون بسته‌ی اضافه)
import * as imageAi from './image-ai.mjs';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DASH, ROOT, DATA, config, getSettings, saveSettings, getSecrets, saveSecrets } from './store.mjs';
import { httpError, inside, toPosix, readJson, writeJson, maskMobile, normalizeMobile, nowIso, writeAtomic } from './util.mjs';
import * as auth from './auth.mjs';
import * as content from './content.mjs';
import * as studio from './studio.mjs';
import * as toolsAdmin from './tools.mjs';
import * as ai from './ai.mjs';
import * as snaps from './snapshots.mjs';
import * as media from './media.mjs';
import * as runner from './runner.mjs';
import * as gh from './github.mjs';
import { addTouched } from './touched.mjs';
import { logEvent, readLog } from './log.mjs';
import { browserStatus, ensure } from './setup.mjs';
import { buildSummary, applySummaryToProject, bumpVersion, suggestBump, projectVersion } from './summary.mjs';

const UI = path.join(DASH, 'ui');
const PORT = Number(process.env.DASHBOARD_PORT || config.port || 4399);
const actorOf = (s) => `user:${maskMobile(s.mobile)}`;
const sseClients = new Set();
let server = null;

// ---------- ابزارهای HTTP ----------
const send = (res, status, body, headers = {}) => {
  const isBuf = Buffer.isBuffer(body) || typeof body === 'string';
  res.writeHead(status, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(isBuf ? {} : { 'content-type': 'application/json; charset=utf-8' }), ...headers });
  res.end(isBuf ? body : JSON.stringify(body));
};
async function readBody(req, limit) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw httpError(413, 'حجم فایل بیش از حد مجاز است'); chunks.push(c); }
  return Buffer.concat(chunks);
}
const readJsonBody = async (req) => { const b = await readBody(req, 2 * 1024 * 1024); if (!b.length) return {}; try { return JSON.parse(b.toString('utf8')); } catch { throw httpError(400, 'درخواست درست نیست'); } };

function serveFile(req, res, abs) {
  const ext = path.extname(abs).toLowerCase();
  const type = media.MIME[ext] ?? 'application/octet-stream';
  const st = fs.statSync(abs);
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '');
  const base = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(ext === '.svg' ? { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" } : {}) };
  if (range && (range[1] || range[2])) {
    let a = range[1] ? Number(range[1]) : Math.max(0, st.size - Number(range[2])); const b = range[1] && range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
    if (a > b || a >= st.size) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...base, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 });
    return fs.createReadStream(abs, { start: a, end: b }).pipe(res);
  }
  res.writeHead(200, { ...base, 'content-length': st.size });
  fs.createReadStream(abs).pipe(res);
}

function fileFromQuery(p) {
  const raw = String(p ?? '');
  if (raw.includes('\0') || raw.includes('\\') || raw.split('/').includes('..')) throw httpError(403, 'این مسیر قابل نمایش نیست');
  const abs = inside(ROOT, raw);
  // مسیر «واقعی» (بعد از حل شدن) باید در پوشه‌های مجاز باشد؛ هیچ‌چیز از .data جز فیلم‌های بارگذاری‌شده
  const rel = toPosix(path.relative(ROOT, abs));
  if (!media.SERVE_ROOTS.some((r) => rel.startsWith(r + '/'))) throw httpError(403, 'این مسیر قابل نمایش نیست');
  if (rel.startsWith('dashboard/.data/') && !rel.startsWith('dashboard/.data/uploads/videos/')) throw httpError(403, 'این مسیر قابل نمایش نیست');
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw httpError(404, 'فایل پیدا نشد');
  const ext = path.extname(abs).toLowerCase();
  if (!media.MIME[ext] || ext === '.json') throw httpError(415, 'نوع فایل پشتیبانی نمی‌شود');
  // پیوندهای نمادین به بیرون از ریشه هم مجاز نیست
  const real = fs.realpathSync(abs);
  if (!real.startsWith(fs.realpathSync(ROOT) + path.sep)) throw httpError(403, 'این مسیر قابل نمایش نیست');
  return abs;
}
// کد مورد در ساخت مسیر فایل به کار می‌رود؛ فقط حرف، عدد، خط تیره و زیرخط (جلوگیری از path traversal)
const decodePart = (s) => { try { return decodeURIComponent(s); } catch { throw httpError(400, 'آدرس درخواست درست نیست'); } };
const itemRef = (m) => {
  const type = decodePart(m[1]), code = decodePart(m[2]);
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(code)) throw httpError(400, 'کد مورد نامعتبر است');
  return { type, code };
};

// نوشتن‌های هم‌زمان روی یک مورد به صف می‌روند تا یکی تغییر دیگری را پاک نکند
const locks = new Map();
function withLock(key, fn) {
  const run = (locks.get(key) ?? Promise.resolve()).then(fn, fn);
  const tail = run.catch(() => {}).then(() => { if (locks.get(key) === tail) locks.delete(key); });
  locks.set(key, tail);
  return run;
}
function needType(type) { if (!config.types[type]) throw httpError(404, 'نوع محتوا نامعتبر است'); }

// ---------- مسیرها ----------
// [method, regex, handler(ctx)] ؛ public: بدون ورود
const routes = [];
const R = (method, re, fn, opts = {}) => routes.push({ method, re, fn, ...opts });

R('POST', /^\/api\/login$/, async ({ req, res, body, ip }) => {
  const r = auth.login(body.mobile, body.password, ip);
  logEvent({ actor: `user:${maskMobile(r.mobile)}`, action: 'login', result: 'ok' });
  send(res, 200, { ok: true, mobile: maskMobile(r.mobile) }, { 'set-cookie': `cd_sid=${r.token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${r.maxAge}` });
}, { public: true });
R('POST', /^\/api\/logout$/, ({ res, session }) => { auth.logout(session.token); send(res, 200, { ok: true }, { 'set-cookie': 'cd_sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' }); });
R('GET', /^\/api\/me$/, ({ res, session }) => send(res, 200, { mobile: maskMobile(session.mobile), initialPassword: auth.isInitial(session.mobile), version: JSON.parse(fs.readFileSync(path.join(DASH, 'package.json'), 'utf8')).version, project: projectVersion(), name: config.name }));
R('POST', /^\/api\/change-password$/, ({ res, body, session }) => {
  auth.changePassword(session.mobile, body.current, body.next);
  logEvent({ actor: actorOf(session), action: 'change-password', result: 'ok' });
  send(res, 200, { ok: true, message: 'رمز عبور تغییر کرد. دوباره وارد شوید.' }, { 'set-cookie': 'cd_sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
});

// --- فهرست و رویدادهای زنده ---
R('GET', /^\/api\/items$/, ({ res, url }) => {
  const list = content.listItems(url.searchParams.get('type') || undefined);
  send(res, 200, { items: list, types: Object.fromEntries(Object.entries(config.types).map(([k, v]) => [k, v.label])), toneKnown: content.toneKnown() });
});
R('GET', /^\/api\/events$/, ({ res }) => {
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive' });
  res.write('retry: 3000\n\n'); sseClients.add(res); res.on('close', () => sseClients.delete(res));
}, { raw: true });
R('POST', /^\/api\/rescan$/, async ({ res, session }) => { await content.scanAll(); logEvent({ actor: actorOf(session), action: 'rescan' }); send(res, 200, { ok: true, count: content.listItems().length }); });
R('POST', /^\/api\/seen$/, ({ res, body }) => { if (body.all) content.markAllSeen(); else content.markSeen(body.type, body.code); send(res, 200, { ok: true }); });

// --- یک مورد ---
R('GET', /^\/api\/item\/([^/]+)\/([^/]+)$/, async ({ res, m, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const d = await content.getItem(type, code);
  send(res, 200, { ...d, drafts: media.listDrafts(code), attachments: media.listAttachments(code), videos: media.listVideos(code), log: readLog({ itemCode: code, limit: 20 }) });
});
R('PUT', /^\/api\/item\/([^/]+)\/([^/]+)\/body$/, async ({ res, m, body, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const r = await content.updateBody(type, code, body.body, body.base, actorOf(session));
  if (!r.unchanged) { addTouched([r.file], actorOf(session)); logEvent({ actor: actorOf(session), action: 'edit-body', itemType: type, itemCode: code, result: 'ok', snapshotId: r.snapshot.id, summary: `ویرایش متن ${code}` }); }
  send(res, 200, { ok: true, unchanged: !!r.unchanged, snapshotId: r.snapshot.id });
});
R('PUT', /^\/api\/item\/([^/]+)\/([^/]+)\/faq$/, async ({ res, m, body, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const r = await content.updateFaq(type, code, body.faq, actorOf(session));
  if (!r.unchanged) { addTouched([r.file], actorOf(session)); logEvent({ actor: actorOf(session), action: 'edit-faq', itemType: type, itemCode: code, result: 'ok', snapshotId: r.snapshot.id, summary: `ویرایش پرسش‌ها ${code}` }); }
  send(res, 200, { ok: true, snapshotId: r.snapshot.id });
});
R('PUT', /^\/api\/item\/([^/]+)\/([^/]+)\/tools$/, async ({ res, m, body, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const r = await content.updateTools(type, code, body.tools, actorOf(session));
  if (!r.unchanged) addTouched([r.file], actorOf(session));
  send(res, 200, { ok: true });
});
const toolLog = (session, action, slug, files) => { if (files) addTouched(files, actorOf(session)); logEvent({ actor: actorOf(session), action, itemType: null, itemCode: slug, result: 'ok', summary: `ابزار ${slug}: ${action}` }); };
R('GET', /^\/api\/tools$/, async ({ res }) => send(res, 200, toolsAdmin.list()));
R('POST', /^\/api\/tools$/, async ({ res, body, session }) => { toolLog(session, 'tool-new', body.slug, [toolsAdmin.save(body, true)]); send(res, 200, { ok: true }); });
R('PUT', /^\/api\/tools\/([\w-]+)$/, async ({ res, m, body, session }) => { toolLog(session, 'tool-edit', m[1], [toolsAdmin.save({ ...body, slug: m[1] }, false)]); send(res, 200, { ok: true }); });
R('DELETE', /^\/api\/tools\/([\w-]+)$/, async ({ res, m, session }) => { toolLog(session, 'tool-delete', m[1], [toolsAdmin.remove(m[1])]); send(res, 200, { ok: true }); });
R('POST', /^\/api\/tools-restore$/, async ({ res, body, session }) => { toolLog(session, 'tool-restore', body.id, [toolsAdmin.restore(body.id)]); send(res, 200, { ok: true }); });
R('POST', /^\/api\/tools\/([\w-]+)\/upload$/, async ({ req, res, m, url, session }) => {
  const r = toolsAdmin.upload(m[1], url.searchParams.get('kind'), await readBody(req, toolsAdmin.MAX_UPLOAD));
  toolLog(session, 'tool-upload', m[1], r.files); send(res, 200, { ok: true, count: r.count });
});
R('POST', /^\/api\/tools\/([\w-]+)\/ai$/, async ({ res, m, body }) => {
  const p = toolsAdmin.prompt(m[1]);
  send(res, 200, body.send ? { text: (await ai.generate(p, 'raw')).result } : p);
});
R('POST', /^\/api\/trace$/, async ({ res, body, session }) => {
  fs.appendFileSync(path.join(DATA, 'ui-trace.log'), `${nowIso()} ${actorOf(session)} ${String(body.line ?? '').replace(/\s+/g, ' ').slice(0, 300)}\n`);
  send(res, 200, { ok: true });
});
R('PUT', /^\/api\/item\/([^/]+)\/([^/]+)\/fields$/, async ({ res, m, body, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const r = await content.updateFields(type, code, body.fields, actorOf(session));
  if (!r.unchanged) { addTouched([r.file], actorOf(session)); logEvent({ actor: actorOf(session), action: 'edit-fields', itemType: type, itemCode: code, params: { keys: Object.keys(body.fields ?? {}) }, result: 'ok', snapshotId: r.snapshot.id, summary: `ویرایش اطلاعات ${code}` }); }
  send(res, 200, { ok: true, unchanged: !!r.unchanged, snapshotId: r.snapshot.id });
});
R('PUT', /^\/api\/item\/([^/]+)\/([^/]+)\/steps$/, async ({ res, m, body, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const r = await content.updateSteps(type, code, body.steps, actorOf(session));
  if (!r.unchanged) { addTouched([r.file], actorOf(session)); logEvent({ actor: actorOf(session), action: 'edit-steps', itemType: type, itemCode: code, result: 'ok', snapshotId: r.snapshot.id, summary: `ویرایش مرحله‌های ${code}` }); }
  send(res, 200, { ok: true, unchanged: !!r.unchanged, snapshotId: r.snapshot.id });
});
R('POST', /^\/api\/item\/([^/]+)\/([^/]+)\/step-(text|move)$/, async ({ res, m, body, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const act = m[3], who = actorOf(session);
  const r = act === 'text' ? await content.editStepText(type, code, Number(body.n), body.text, who) : await content.moveStep(type, code, Number(body.from), Number(body.to), who);
  if (!r.unchanged) { addTouched([r.file], who); logEvent({ actor: who, action: `step-${act}`, itemType: type, itemCode: code, result: 'ok', snapshotId: r.snapshot.id, summary: `${act === 'text' ? 'ویرایش متن مرحله' : 'جابه‌جایی مرحله'} ${code}` }); }
  send(res, 200, { ok: true, snapshotId: r.snapshot.id });
});
R('PUT', /^\/api\/item\/([^/]+)\/([^/]+)\/quality$/, async ({ res, m, body, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const r = await content.setQuality(type, code, body.value, actorOf(session));
  if (!r.unchanged) { addTouched([r.file], actorOf(session)); logEvent({ actor: actorOf(session), action: 'set-quality', itemType: type, itemCode: code, params: { value: body.value }, result: 'ok', snapshotId: r.snapshot.id, summary: `${code} ← ${body.value}` }); }
  send(res, 200, { ok: true, unchanged: !!r.unchanged, snapshotId: r.snapshot.id });
});
R('PUT', /^\/api\/item\/([^/]+)\/([^/]+)\/video$/, async ({ res, m, body, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const r = await content.updateVideo(type, code, body.video, actorOf(session));
  if (!r.unchanged) { addTouched([r.file], actorOf(session)); logEvent({ actor: actorOf(session), action: 'edit-video', itemType: type, itemCode: code, result: 'ok', snapshotId: r.snapshot.id }); }
  send(res, 200, { ok: true, unchanged: !!r.unchanged, snapshotId: r.snapshot.id });
});

// --- عکس مرحله: چهار منبع (آپلود، لینک، پیش‌نویس، حفظ لینک بیرونی) ---
async function applyStepImage({ type, code, n, buf, alt, blur, session, imageUrl }) {
  const it = await content.getItem(type, code);
  if (!Number.isInteger(n) || n < 1) throw httpError(400, 'شماره‌ی مرحله درست نیست');
  const steps = it.steps.map((s) => ({ n: s.n, image: s.image, imageUrl: s.imageUrl, alt: s.alt, hint: s.hint }));
  let cur = steps.find((s) => s.n === n); if (!cur) { cur = { n }; steps.push(cur); }
  let files = [];
  if (imageUrl) { cur.imageUrl = imageUrl; cur.image = null; }
  else {
    const out = await media.processImage(buf, { blur });
    const rel = media.stepImageRel(it.dir, n, type, code); files = [rel];
    cur.image = media.stepRef(type, code, n); cur.imageUrl = null;
    var pre = snaps.create({ label: `عکس مرحله ${n} — ${code}`, files: [it.file, rel], actor: actorOf(session) });
    media.saveFile(rel, out.buf);
  }
  cur.alt = String(alt ?? cur.alt ?? '').trim();
  const r = await content.updateSteps(type, code, steps, actorOf(session), files, pre ?? null);
  addTouched([...(files), it.file], actorOf(session));
  logEvent({ actor: actorOf(session), action: 'step-image', itemType: type, itemCode: code, params: { n, source: imageUrl ? 'link' : 'file' }, result: 'ok', snapshotId: r.snapshot.id, summary: `عکس مرحله ${n} برای ${code}` });
  return r;
}
R('POST', /^\/api\/item\/([^/]+)\/([^/]+)\/step-image$/, async ({ req, res, m, url, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const buf = await readBody(req, media.MAX_IMG);
  let blur = [];
  try { blur = JSON.parse(url.searchParams.get('blur') || '[]'); } catch { throw httpError(400, 'اطلاعات کادرها درست نیست'); }
  if (!Array.isArray(blur)) throw httpError(400, 'اطلاعات کادرها درست نیست');
  const r = await applyStepImage({ type, code, n: Number(url.searchParams.get('n')), buf, alt: url.searchParams.get('alt'), blur, session });
  send(res, 200, { ok: true, snapshotId: r.snapshot.id });
});
R('POST', /^\/api\/probe-image$/, async ({ res, body }) => { const r = await media.fetchImage(body.url); send(res, 200, { ok: true, type: r.type, size: r.size, preview: `data:${r.type};base64,${r.buf.toString('base64')}` }); });
R('POST', /^\/api\/item\/([^/]+)\/([^/]+)\/step-image-link$/, async ({ res, m, body, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const n = Number(body.n);
  if (body.mode === 'keep') {
    if (!/^https:\/\//.test(body.url ?? '')) throw httpError(400, 'برای نگه‌داشتن لینک، آدرس باید https:// باشد');
    await media.fetchImage(body.url);
    const r = await applyStepImage({ type, code, n, imageUrl: body.url, alt: body.alt, session });
    return send(res, 200, { ok: true, snapshotId: r.snapshot.id });
  }
  const f = await media.fetchImage(body.url);
  const r = await applyStepImage({ type, code, n, buf: f.buf, alt: body.alt, blur: body.blur, session });
  send(res, 200, { ok: true, snapshotId: r.snapshot.id });
});
R('POST', /^\/api\/item\/([^/]+)\/([^/]+)\/step-image-draft$/, async ({ res, m, body, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const buf = media.readDraft(String(body.rel ?? ''));
  const r = await applyStepImage({ type, code, n: Number(body.n), buf, alt: body.alt, blur: body.blur, session });
  send(res, 200, { ok: true, snapshotId: r.snapshot.id });
});
// --- ضبط تصویر از صفحه‌نمایش: هر عکس فوراً به‌صورت پیش‌نویس ذخیره می‌شود (با بسته‌شدن مرورگر هم از دست نمی‌رود) ---
R('POST', /^\/api\/item\/([^/]+)\/([^/]+)\/capture$/, async ({ req, res, m, session }) => {
  const { type, code } = itemRef(m); needType(type); await content.getItem(type, code);
  const r = await media.saveCapture(code, await readBody(req, media.MAX_IMG));
  logEvent({ actor: actorOf(session), action: 'capture', itemType: type, itemCode: code, params: { file: r.rel }, result: 'ok' });
  send(res, 200, r);
});
R('GET', /^\/api\/item\/([^/]+)\/([^/]+)\/hashes$/, async ({ res, m }) => {
  const { type, code } = itemRef(m); needType(type);
  const d = await content.getItem(type, code);
  const imgs = Object.fromEntries(d.steps.filter((s) => s.image).map((s) => [s.n, s.image]));
  send(res, 200, { ...(await media.existingHashes(code, d.dir, imgs)), dupDistance: media.DUP_DISTANCE, steps_text: d.steps.map((s) => ({ n: s.n, text: s.text, hasImage: !!(s.image || s.imageUrl) })) });
});
R('POST', /^\/api\/item\/([^/]+)\/([^/]+)\/assign$/, async ({ res, m, body, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const r = await content.assignDrafts(type, code, body.items, { addSteps: !!body.addSteps }, actorOf(session));
  addTouched([...r.files, r.file], actorOf(session));
  logEvent({ actor: actorOf(session), action: 'assign-captures', itemType: type, itemCode: code, params: { count: r.assigned, addedSteps: r.addedSteps }, result: 'ok', snapshotId: r.snapshot.id, summary: `${r.assigned} عکس در مرحله‌های ${code} ثبت شد${r.addedSteps ? ` (${r.addedSteps} مرحله‌ی تازه)` : ''}` });
  send(res, 200, { ok: true, assigned: r.assigned, addedSteps: r.addedSteps, snapshotId: r.snapshot.id });
});
R('DELETE', /^\/api\/draft$/, ({ res, url, session }) => { media.deleteDraft(url.searchParams.get('rel') ?? ''); logEvent({ actor: actorOf(session), action: 'draft-delete', params: { rel: url.searchParams.get('rel') } }); send(res, 200, { ok: true }); });

// --- مورد تازه، واردکردن، مرحله‌ها و هوش مصنوعی ---
R('GET', /^\/api\/image-settings$/, ({ res }) => send(res, 200, imageAi.imageSettings()));
R('POST', /^\/api\/image-settings$/, ({ res, body, session }) => { const r = imageAi.saveImageSettings(body); logEvent({ actor: actorOf(session), action: 'image-settings', result: 'ok' }); send(res, 200, r); });
R('GET', /^\/api\/item\/guides\/([^/]+)\/cover-prompt$/, async ({ res, m }) => { const d = await content.getItem('guides', decodeURIComponent(m[1])); send(res, 200, { prompt: imageAi.coverPrompt({ ...d, body: d.bodyText }) }); });
R('POST', /^\/api\/ai\/image$/, async ({ res, body, session }) => { const r = await imageAi.generateImage(body.prompt); logEvent({ actor: actorOf(session), action: 'ai-image', result: 'ok' }); send(res, 200, r); });
R('GET', /^\/api\/studio\/meta$/, ({ res }) => send(res, 200, { ...studio.meta(), defaultPrompt: ai.DEFAULT_SYSTEM, ai: { ...getSettings().ai, keySet: !!getSecrets().aiKey } }));
R('POST', /^\/api\/studio\/check$/, ({ res, body }) => send(res, 200, studio.normalize(body.type, body.markdown, body)));
R('POST', /^\/api\/studio\/create$/, async ({ res, body, session }) => {
  const who = actorOf(session);
  const r = await studio.create(body.type, body, who);
  addTouched([r.file], who); logEvent({ actor: who, action: 'create-item', itemType: body.type, itemCode: r.code, result: 'ok', snapshotId: r.snapshotId, summary: `${r.code} ساخته شد` });
  send(res, 200, { ok: true, code: r.code, notes: r.notes, snapshotId: r.snapshotId });
});
const promptFor = async (body) => {
  if (!body.code) return ai.buildPrompt(body);
  const d = await content.getItem(body.type, body.code);
  const keepSteps = d.steps.some((s) => s.image || s.imageUrl || s.hint) ? d.steps.length : 0;
  return ai.buildPrompt({ ...body, title: d.title, category: d.category, keepSteps, file: body.mode === 'audit' && body.code ? content.rawFile(body.type, body.code) : '', current: { seoTitle: d.fields.find((f) => f.key === 'seoTitle')?.value, description: d.description, quickAnswer: d.quickAnswer, body: d.bodyText, faq: d.faq } });
};
R('POST', /^\/api\/ai\/prompt$/, async ({ res, body }) => send(res, 200, await promptFor(body)));
R('POST', /^\/api\/ai\/parse$/, ({ res, body }) => send(res, 200, { result: ai.parseAnswer(body.text, body.mode) }));
R('POST', /^\/api\/ai\/generate$/, async ({ res, body, session }) => {
  const r = await ai.generate(await promptFor(body), body.mode);
  logEvent({ actor: actorOf(session), action: 'ai-generate', itemType: body.type, itemCode: body.code, params: { mode: body.mode, model: r.model }, result: 'ok', summary: `درخواست از ${r.model}` });
  send(res, 200, r);
});
R('POST', /^\/api\/item\/([^/]+)\/([^/]+)\/(ai-apply|step-add|step-delete|faq-from-body)$/, async ({ res, m, body, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const who = actorOf(session), act = m[3];
  const r = act === 'ai-apply' ? await content.applyGenerated(type, code, body.result ?? {}, { force: !!body.force }, who)
    : act === 'faq-from-body' ? await content.faqFromBody(type, code, who)
    : act === 'step-add' ? await content.addStep(type, code, body.text, who) : await content.deleteStep(type, code, Number(body.n), who);
  addTouched([r.file], who);
  logEvent({ actor: who, action: act, itemType: type, itemCode: code, result: 'ok', snapshotId: r.snapshot.id, summary: `${{ 'ai-apply': 'متن هوش مصنوعی روی', 'step-add': 'مرحله‌ی تازه در', 'step-delete': 'حذف مرحله از', 'faq-from-body': 'انتقال پرسش‌ها از متن' }[act]} ${code}` });
  send(res, 200, { ok: true, snapshotId: r.snapshot.id });
});

// --- پیوست‌ها و فیلم ---
R('POST', /^\/api\/item\/([^/]+)\/([^/]+)\/cover$/, async ({ req, res, m, url, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const alt = (url.searchParams.get('alt') ?? '').trim();
  if (alt.length < 3) throw httpError(400, 'توضیح عکس را بنویسید (حداقل ۳ حرف)');
  const out = await media.processImage(await readBody(req, media.MAX_IMG), { maxWidth: 1200 });
  const r = await content.setCover(type, code, out.buf, alt, actorOf(session));
  addTouched([r.file ?? r.rel, r.rel], actorOf(session));
  logEvent({ actor: actorOf(session), action: 'cover', itemType: type, itemCode: code, result: 'ok', snapshotId: r.snapshot.id, summary: `تصویر شاخص ${code}` });
  send(res, 200, { ok: true, snapshotId: r.snapshot.id });
});
R('POST', /^\/api\/item\/([^/]+)\/([^/]+)\/attachment$/, async ({ req, res, m, url, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const buf = await readBody(req, 21 * 1024 * 1024);
  const a = media.saveAttachment(code, { name: url.searchParams.get('name') ?? 'file', title: url.searchParams.get('title'), kind: url.searchParams.get('kind'), downloadable: url.searchParams.get('downloadable') !== '0', description: url.searchParams.get('description') }, buf);
  const snap = snaps.create({ label: `پیوست ${code}`, files: a.files, actor: actorOf(session) });
  const entry = a.commit(); addTouched(a.files, actorOf(session));
  logEvent({ actor: actorOf(session), action: 'attachment-add', itemType: type, itemCode: code, params: { file: entry.file, kind: entry.kind }, result: 'ok', snapshotId: snap.id });
  send(res, 200, { ok: true, entry, snapshotId: snap.id });
});
R('PUT', /^\/api\/item\/([^/]+)\/([^/]+)\/attachment$/, async ({ res, m, body, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const a = media.updateAttachment(code, String(body.file ?? ''), body);
  const snap = snaps.create({ label: `ویرایش پیوست ${code}`, files: a.files, actor: actorOf(session) });
  a.commit(); addTouched(a.files, actorOf(session));
  logEvent({ actor: actorOf(session), action: 'attachment-edit', itemType: type, itemCode: code, result: 'ok', snapshotId: snap.id });
  send(res, 200, { ok: true, snapshotId: snap.id });
});
R('DELETE', /^\/api\/item\/([^/]+)\/([^/]+)\/attachment$/, async ({ res, m, url, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const a = media.removeAttachment(code, url.searchParams.get('file') ?? '');
  const snap = snaps.create({ label: `حذف پیوست ${code}`, files: a.files, actor: actorOf(session) });
  a.commit(); addTouched(a.files, actorOf(session));
  logEvent({ actor: actorOf(session), action: 'attachment-remove', itemType: type, itemCode: code, result: 'ok', snapshotId: snap.id });
  send(res, 200, { ok: true, snapshotId: snap.id });
});
R('POST', /^\/api\/item\/([^/]+)\/([^/]+)\/video-upload$/, async ({ req, res, m, url, session }) => {
  const { type, code } = itemRef(m); needType(type);
  const v = media.saveVideo(code, url.searchParams.get('name') ?? 'video.mp4');
  let n = 0; const MAX = 2 * 1024 * 1024 * 1024;
  await new Promise((ok, bad) => { req.on('data', (c) => { n += c.length; if (n > MAX) { req.destroy(); v.stream.destroy(); bad(httpError(413, 'حجم فیلم بیش از ۲ گیگابایت است')); } }); req.pipe(v.stream); v.stream.on('finish', ok); v.stream.on('error', bad); req.on('error', bad); });
  logEvent({ actor: actorOf(session), action: 'video-upload', itemType: type, itemCode: code, params: { file: v.file, bytes: n }, result: 'ok' });
  send(res, 200, { ok: true, file: v.file });
});

// فیلم MP4 برای خود سایت (public/videos) — گیت‌هاب فایل بزرگ را نمی‌پذیرد، پس سقف ۵۰ مگابایت
R('POST', /^\/api\/item\/([^/]+)\/([^/]+)\/video-public$/, async ({ req, res, m, session }) => {
  const { type, code } = itemRef(m); needType(type); await content.getItem(type, code);
  const buf = await readBody(req, 50 * 1024 * 1024);
  if (buf.length < 12 || buf.toString('latin1', 4, 8) !== 'ftyp') throw httpError(415, 'فقط فایل MP4 پذیرفته می‌شود');
  const rel = `public/videos/${code}.mp4`;
  const snap = snaps.create({ label: `فیلم ${code}`, files: [rel], actor: actorOf(session) });
  media.saveFile(rel, buf); addTouched([rel], actorOf(session));
  logEvent({ actor: actorOf(session), action: 'video-public', itemType: type, itemCode: code, params: { bytes: buf.length }, result: 'ok', snapshotId: snap.id });
  send(res, 200, { ok: true, src: `/videos/${code}.mp4`, snapshotId: snap.id });
});
// لینک‌های مرجع هر مورد (فقط روی همین کامپیوتر؛ وارد سایت نمی‌شود)
const LINKS = path.join(DATA, 'links.json');
const linkKey = (m) => { const { type, code } = itemRef(m); needType(type); return `${type}/${code}`; };
R('GET', /^\/api\/item\/([^/]+)\/([^/]+)\/links$/, ({ res, m }) => send(res, 200, { links: readJson(LINKS, {})[linkKey(m)] ?? [] }));
R('PUT', /^\/api\/item\/([^/]+)\/([^/]+)\/links$/, ({ res, m, body }) => {
  const key = linkKey(m);
  const links = (Array.isArray(body.links) ? body.links : []).slice(0, 30).map((x) => ({ url: String(x.url ?? '').trim().slice(0, 500), note: String(x.note ?? '').trim().slice(0, 200) })).filter((x) => x.url);
  if (links.some((x) => !/^https?:\/\/\S+$/.test(x.url))) throw httpError(400, 'هر لینک باید با http:// یا https:// شروع شود');
  writeJson(LINKS, { ...readJson(LINKS, {}), [key]: links });
  send(res, 200, { ok: true, links });
});

// چک‌لیست آزمایش داشبورد
const CHECK = path.join(DATA, 'test-checklist.json');
R('GET', /^\/api\/checklist$/, ({ res }) => send(res, 200, { results: readJson(CHECK, {}) }));
R('PUT', /^\/api\/checklist$/, ({ res, body }) => {
  const results = {};
  for (const [id, r] of Object.entries(body.results ?? {}).slice(0, 100)) {
    if (/^[a-z0-9]{2,6}$/.test(id)) results[id] = { s: ['ok', 'bad', 'skip'].includes(r?.s) ? r.s : undefined, note: String(r?.note ?? '').slice(0, 1000) };
  }
  writeJson(CHECK, results); send(res, 200, { ok: true });
});
R('POST', /^\/api\/checklist\/report$/, ({ res, session }) => {
  let errors = [];
  try { errors = fs.readFileSync(path.join(DATA, 'ui-trace.log'), 'utf8').split('\n').filter((l) => / (error|message): /.test(l)).slice(-30); } catch { /* هنوز چیزی ثبت نشده */ }
  errors.push(...readLog({ limit: 200 }).filter((e) => e.result === 'failed').slice(0, 10).map((e) => `${e.time} ${e.action}: ${e.summary ?? ''}`));
  const v = Object.values(readJson(CHECK, {}));
  logEvent({ actor: actorOf(session), action: 'test-report', result: 'ok', summary: `گزارش آزمایش: ${v.filter((x) => x.s === 'ok').length} درست، ${v.filter((x) => x.s === 'bad').length} خطا` });
  send(res, 200, { errors });
});

// --- فایل‌ها (فقط پوشه‌های مجاز) ---
R('GET', /^\/api\/file$/, ({ req, res, url }) => serveFile(req, res, fileFromQuery(url.searchParams.get('p'))), { raw: true });

// --- دستورها ---
R('GET', /^\/api\/commands$/, ({ res }) => send(res, 200, { groups: runner.listCommands(), running: runner.runningServices(), jobs: runner.listJobs().slice(0, 12) }));
R('POST', /^\/api\/run$/, ({ res, body, session }) => send(res, 200, runner.start({ script: body.script, params: body.params ?? {}, confirm: !!body.confirm, actor: actorOf(session) })));
R('GET', /^\/api\/job\/([\w]+)$/, ({ res, m }) => { const j = runner.getJob(m[1]); j ? send(res, 200, j) : send(res, 404, { error: 'کار پیدا نشد' }); });
R('GET', /^\/api\/job\/([\w]+)\/stream$/, ({ res, m }) => { if (!runner.subscribe(m[1], res)) send(res, 404, { error: 'کار پیدا نشد' }); }, { raw: true });
R('POST', /^\/api\/job\/([\w]+)\/stop$/, ({ res, m }) => send(res, 200, runner.stop(m[1])));

// --- نسخه‌ی پشتیبان و بازگردانی ---
R('GET', /^\/api\/snapshots$/, ({ res }) => send(res, 200, { snapshots: snaps.list().slice(0, 60) }));
R('POST', /^\/api\/undo$/, async ({ res, body, session }) => {
  const r = snaps.restore(String(body.snapshotId ?? ''), actorOf(session));
  const files = [...r.restored.files.map((f) => f.rel)];
  await content.scanAll();
  logEvent({ actor: actorOf(session), action: 'undo', params: { snapshotId: body.snapshotId, label: r.restored.label }, result: 'ok', summary: `بازگردانی «${r.restored.label}»` });
  send(res, 200, { ok: true, label: r.restored.label, undoId: r.undoId });
});

// --- هدف‌های عکس خودکار (targets.json) ---
const TARGETS = 'tools/shots/targets.json';
R('GET', /^\/api\/targets$/, ({ res }) => send(res, 200, readJson(path.join(ROOT, TARGETS), { viewport: { width: 1280, height: 760 }, guides: {} })));
R('PUT', /^\/api\/targets\/([A-Z]{2,5}-\d{3})$/, ({ res, m, body, session }) => {
  const cfg = readJson(path.join(ROOT, TARGETS), { viewport: { width: 1280, height: 760 }, guides: {} });
  const g = body.guide ?? {};
  const steps = (g.steps ?? []).map((s) => {
    if (!/^(https:\/\/|http:\/\/localhost)/.test(s.url ?? '')) throw httpError(400, 'آدرس هر مرحله باید با https:// شروع شود');
    if (String(s.alt ?? '').length < 8) throw httpError(400, 'توضیح عکس (alt) حداقل ۸ نویسه باشد');
    if (!Number.isInteger(Number(s.n)) || Number(s.n) < 1) throw httpError(400, 'شماره‌ی مرحله درست نیست');
    const o = { ...s, n: Number(s.n) }; if (!o.waitFor) o.waitFor = 'body'; return o;
  });
  if (!steps.length) throw httpError(400, 'حداقل یک مرحله لازم است');
  const snap = snaps.create({ label: `هدف عکس ${m[1]}`, files: [TARGETS], actor: actorOf(session) });
  cfg.guides[m[1]] = { ...(cfg.guides[m[1]] ?? {}), auto: g.auto !== false, enabled: g.enabled !== false, _title: g._title ?? cfg.guides[m[1]]?._title ?? '', steps };
  writeJson(path.join(ROOT, TARGETS), cfg); addTouched([TARGETS], actorOf(session));
  logEvent({ actor: actorOf(session), action: 'edit-targets', itemCode: m[1], result: 'ok', snapshotId: snap.id });
  send(res, 200, { ok: true, snapshotId: snap.id });
});

// --- ارسال/دریافت گیت‌هاب ---
R('POST', /^\/api\/github\/check$/, async ({ res }) => send(res, 200, await gh.checkToken()));
R('GET', /^\/api\/github\/status$/, async ({ res }) => send(res, 200, await gh.status()));
R('POST', /^\/api\/github\/send$/, async ({ res, body, session }) => {
  const r = await gh.send({ paths: body.paths, message: body.message, mode: body.mode, actorLabel: maskMobile(session.mobile) });
  logEvent({ actor: actorOf(session), action: 'github-send', params: { mode: r.mode, files: r.files, url: r.url }, result: 'ok', summary: `ارسال ${r.files} فایل (${r.mode === 'pr' ? 'Pull Request' : 'مستقیم'})` });
  send(res, 200, r);
});
R('GET', /^\/api\/github\/pull-preview$/, async ({ res }) => send(res, 200, await gh.pullPreview()));
R('POST', /^\/api\/github\/pull$/, async ({ res, body, session }) => {
  const r = await gh.pull(body.paths, actorOf(session)); await content.scanAll();
  logEvent({ actor: actorOf(session), action: 'github-pull', params: { count: r.count }, result: 'ok', snapshotId: r.snapshot.id, summary: `دریافت ${r.count} فایل از گیت‌هاب` });
  send(res, 200, { ok: true, count: r.count, snapshotId: r.snapshot.id });
});

// --- تنظیمات ---
const publicSettings = () => {
  const s = getSettings(); const sec = getSecrets();
  return { ...s, githubTokenSet: !!sec.githubToken, githubTokenHint: sec.githubToken ? `…${sec.githubToken.slice(-4)}` : '', urls: listenUrls(), port: PORT };
};
R('GET', /^\/api\/settings$/, ({ res }) => send(res, 200, publicSettings()));
R('PUT', /^\/api\/settings$/, async ({ res, body, session }) => {
  const prev = getSettings();
  // اگر مقصد هوش مصنوعی عوض شود، کلید قبلی به آدرس تازه فرستاده نمی‌شود
  const moved = body.ai && ['provider', 'baseUrl'].some((k) => body.ai[k] !== undefined && String(body.ai[k]).trim() !== prev.ai[k]);
  saveSettings({ ...(body.ai ? { ai: body.ai } : {}), chromiumPath: body.chromiumPath, browsersPath: body.browsersPath, mobileAccess: body.mobileAccess, github: body.github });
  if (typeof body.aiKey === 'string' && body.aiKey.trim()) saveSecrets({ aiKey: body.aiKey.trim() });
  else if (moved && getSecrets().aiKey) saveSecrets({ aiKey: '' });
  if (typeof body.githubToken === 'string' && body.githubToken.trim()) {
    const t = body.githubToken.trim();
    if (!/^(github_pat_|gh[pousr]_)[\w]+$/.test(t)) throw httpError(400, 'قالب توکن درست نیست (باید با github_pat_ یا ghp_ شروع شود)');
    saveSecrets({ githubToken: t });
  }
  if (body.clearGithubToken) saveSecrets({ githubToken: '' });
  logEvent({ actor: actorOf(session), action: 'settings', params: { mobileAccess: !!body.mobileAccess, repo: body.github?.repo }, result: 'ok' });
  if (prev.mobileAccess !== !!body.mobileAccess) setTimeout(() => listen(), 300);
  send(res, 200, publicSettings());
});
R('GET', /^\/api\/browser-status$/, ({ res }) => send(res, 200, browserStatus()));
R('POST', /^\/api\/browser-install$/, ({ res }) => { const s = ensure({ quiet: true }); send(res, 200, s); });

// --- گزارش‌ها، لاگ، نسخه ---
R('GET', /^\/api\/log$/, ({ res, url }) => send(res, 200, { events: readLog({ limit: Number(url.searchParams.get('limit') ?? 150), itemCode: url.searchParams.get('code') || undefined }) }));
R('GET', /^\/api\/ai-summary$/, async ({ res }) => send(res, 200, { markdown: await buildSummary() }));
R('POST', /^\/api\/ai-summary\/apply$/, async ({ res, session }) => { const r = await applySummaryToProject(); logEvent({ actor: actorOf(session), action: 'ai-summary-apply', result: 'ok' }); send(res, 200, r); });
R('GET', /^\/api\/version\/suggest$/, ({ res }) => send(res, 200, suggestBump()));
R('POST', /^\/api\/version\/bump$/, ({ res, body, session }) => {
  const snap = snaps.create({ label: 'ثبت نسخه', files: ['package.json', 'CHANGELOG.md', 'PROJECT.md'], actor: actorOf(session) });
  const r = bumpVersion(body.level, body.notes); addTouched(['package.json', 'CHANGELOG.md', 'PROJECT.md'], actorOf(session));
  logEvent({ actor: actorOf(session), action: 'version-bump', params: r, result: 'ok', snapshotId: snap.id, summary: `نسخه ${r.from} ← ${r.to}` });
  send(res, 200, { ...r, snapshotId: snap.id });
});

// ---------- پردازش درخواست ----------
function listenUrls() {
  const urls = [`http://localhost:${PORT}`];
  if (getSettings().mobileAccess) for (const list of Object.values(os.networkInterfaces())) for (const i of list ?? []) if (i.family === 'IPv4' && !i.internal) urls.push(`http://${i.address}:${PORT}`);
  return urls;
}
// حتی در حالت موبایل فقط آدرس‌های خود همین کامپیوتر پذیرفته می‌شوند (جلوگیری از DNS rebinding)
const hostOk = (req) => {
  const h = String(req.headers.host ?? '').toLowerCase();
  const names = ['localhost', '127.0.0.1'];
  if (getSettings().mobileAccess) {
    names.push(os.hostname().toLowerCase(), `${os.hostname().toLowerCase()}.local`);
    for (const list of Object.values(os.networkInterfaces())) for (const i of list ?? []) if (i.family === 'IPv4') names.push(i.address);
  }
  return names.some((n) => h === n || h === `${n}:${PORT}`);
};

async function handle(req, res) {
  try {
    if (!hostOk(req)) return send(res, 421, { error: 'این آدرس مجاز نیست' });
    const url = new URL(req.url, 'http://x');
    const ip = req.socket.remoteAddress ?? '';
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD' && !String(req.headers['x-requested-with'] ?? '').includes('dashboard')) return send(res, 403, { error: 'درخواست نامعتبر' });
      const route = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
      if (!route) return send(res, 404, { error: 'مسیر پیدا نشد' });
      const session = auth.sessionFrom(req);
      if (!route.public && !session) return send(res, 401, { error: 'اول وارد شوید', login: true });
      const m = route.re.exec(url.pathname);
      let body = {};
      const ct = String(req.headers['content-type'] ?? '');
      if (!route.raw && ['POST', 'PUT', 'PATCH'].includes(req.method) && ct.includes('json')) body = await readJsonBody(req);
      const run = () => route.fn({ req, res, url, m, body, session, ip });
      const item = req.method !== 'GET' && /^\/api\/item\/([^/]+)\/([^/]+)\/(?!video-upload|capture)/.exec(url.pathname);
      return await (item ? withLock(`${item[1]}/${item[2]}`, run) : run());
    }
    // فایل‌های رابط
    let rel = url.pathname === '/' ? '/index.html' : url.pathname;
    const abs = inside(UI, rel.slice(1));
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return send(res, 404, 'پیدا نشد', { 'content-type': 'text/plain; charset=utf-8' });
    const ext = path.extname(abs).toLowerCase();
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
    const csp = "default-src 'self'; img-src 'self' data: blob: https:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'";
    send(res, 200, fs.readFileSync(abs), { 'content-type': types[ext] ?? 'application/octet-stream', 'content-security-policy': csp, 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
  } catch (e) {
    if (res.headersSent) return res.end();
    const status = e.status ?? 500;
    if (status >= 500) console.error('خطا:', e);
    send(res, status, { error: e.status ? e.message : 'خطای داخلی داشبورد. گزارش فنی در پنجره‌ی برنامه ثبت شد.', ...(status >= 500 ? { detail: String(e.message).slice(0, 300) } : {}) });
  }
}

content.bus.on('items', (info) => { for (const r of sseClients) r.write(`data: ${JSON.stringify({ t: 'items', ...info })}\n\n`); });

export function listen() {
  return new Promise((resolve) => {
    const start = () => {
      const host = getSettings().mobileAccess ? '0.0.0.0' : '127.0.0.1';
      server = http.createServer(handle);
      server.requestTimeout = 0; server.headersTimeout = 30000;
      server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `❌ پورت ${PORT} در حال استفاده است. شاید داشبورد از قبل باز است.` : `❌ ${e.message}`); process.exit(1); });
      server.listen(PORT, host, () => resolve(server));
    };
    if (server) { for (const r of sseClients) r.end(); sseClients.clear(); server.close(() => start()); server.closeAllConnections?.(); } else start();
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  if (!auth.hasUsers()) { console.error('❌ هیچ کاربری تعریف نشده است. فایل dashboard/.data/auth.json پیدا نشد؛ برای ساخت آن به راهنمای «ورود» مراجعه کنید.'); process.exit(1); }
  await content.scanAll();
  content.startWatching();
  await listen();
  const urls = listenUrls();
  console.log(`\n✅ داشبورد ${config.name} آماده است:\n   ${urls.join('\n   ')}\n   (برای بستن، همین پنجره را ببندید یا Ctrl+C بزنید)\n`);
  if (!process.argv.includes('--no-open')) {
    const open = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', urls[0]]] : process.platform === 'darwin' ? ['open', [urls[0]]] : ['xdg-open', [urls[0]]];
    import('node:child_process').then(({ spawn }) => { try { spawn(open[0], open[1], { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch { /* ignore */ } });
  }
  const bye = () => { runner.stopAll(); process.exit(0); };
  process.on('SIGINT', bye); process.on('SIGTERM', bye);
}
