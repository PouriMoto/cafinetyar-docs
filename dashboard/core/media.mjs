// عکس مرحله‌ها (آپلود/لینک/پیش‌نویس‌ها)، تار کردن، پیوست‌ها، فیلم
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import { ROOT, DATA } from './store.mjs';
import { inside, httpError, toPosix, safeName, writeAtomic, readJson, writeJson, nowIso, walk } from './util.mjs';
import * as A from '../adapters/cafinetyar/index.mjs';

const { sharp } = A.loaders(ROOT);
export const hasSharp = () => !!sharp;
export const MAX_IMG = 12 * 1024 * 1024;

export const MIME = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.json': 'application/json' };

// فقط این پوشه‌ها از طریق /api/file قابل‌دیدن‌اند
export const SERVE_ROOTS = ['src/content', 'public', 'drafts', 'dashboard/.data/uploads'];

function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const x = ip.toLowerCase();
  return x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80') || x.startsWith('::ffff:127.') || x.startsWith('::ffff:10.') || x.startsWith('::ffff:192.168.');
}
async function assertPublicUrl(u) {
  let url; try { url = new URL(u); } catch { throw httpError(400, 'لینک درست نیست'); }
  if (!/^https?:$/.test(url.protocol)) throw httpError(400, 'فقط لینک http یا https پذیرفته می‌شود');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => { throw httpError(400, 'آدرس سایت پیدا نشد'); });
  if (addrs.some((a) => privateIp(a.address))) throw httpError(400, 'لینک به شبکه‌ی داخلی اشاره می‌کند و مجاز نیست');
  return url;
}

// دانلود تصویر از لینک (برای پیش‌نمایش و ذخیره)
export async function fetchImage(u) {
  let url = await assertPublicUrl(u);
  let res;
  for (let hop = 0; hop < 4; hop++) {
    res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'cafinetyar-dashboard/0.1' } }).catch((e) => { throw httpError(502, `دسترسی به لینک ممکن نشد: ${e.cause?.code ?? e.message}`); });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { url = await assertPublicUrl(new URL(res.headers.get('location'), url).href); continue; }
    break;
  }
  if (!res.ok) throw httpError(502, `سایت مقصد پاسخ ${res.status} داد`);
  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim();
  if (!/^image\/(png|jpe?g|webp|gif)$/i.test(type)) throw httpError(415, `این لینک عکس نیست (نوع: ${type || 'نامشخص'})`);
  const len = Number(res.headers.get('content-length') ?? 0);
  if (len > MAX_IMG) throw httpError(413, 'حجم عکس بیش از ۱۲ مگابایت است');
  const chunks = []; let size = 0;
  for await (const c of res.body) { size += c.length; if (size > MAX_IMG) throw httpError(413, 'حجم عکس بیش از ۱۲ مگابایت است'); chunks.push(c); }
  return { buf: Buffer.concat(chunks), type, size, finalUrl: url.href };
}

// پردازش: چرخش خودکار، کوچک‌کردن، تار کردن ناحیه‌های انتخابی، webp
export async function processImage(buf, { blur = [], maxWidth = 1280 } = {}) {
  if (!sharp) throw httpError(500, 'بسته‌ی sharp نصب نیست. یک‌بار «npm install» را در پوشه‌ی پروژه بزنید.');
  let img = sharp(buf, { failOn: 'none' }).rotate().resize({ width: maxWidth, withoutEnlargement: true });
  let { data, info } = await img.toBuffer({ resolveWithObject: true });
  const regions = (blur ?? []).slice(0, 30).map((r) => ({
    left: Math.max(0, Math.round(Number(r.x) * info.width)), top: Math.max(0, Math.round(Number(r.y) * info.height)),
    width: Math.round(Number(r.w) * info.width), height: Math.round(Number(r.h) * info.height),
  })).filter((r) => r.width > 3 && r.height > 3);
  if (regions.length) {
    const comps = [];
    for (const r of regions) {
      const w = Math.min(r.width, info.width - r.left), h = Math.min(r.height, info.height - r.top);
      if (w < 3 || h < 3) continue;
      const small = await sharp(data).extract({ left: r.left, top: r.top, width: w, height: h }).resize({ width: Math.max(3, Math.round(w / 14)), height: Math.max(3, Math.round(h / 14)), fit: 'fill', kernel: 'nearest' }).toBuffer();
      const blocky = await sharp(small).resize({ width: w, height: h, fit: 'fill', kernel: 'nearest' }).toBuffer();
      comps.push({ input: blocky, left: r.left, top: r.top });
    }
    if (comps.length) data = await sharp(data).composite(comps).toBuffer();
  }
  const out = await sharp(data).webp({ quality: 72, effort: 5 }).toBuffer();
  return { buf: out, width: info.width, height: info.height };
}

export const stepRef = (type, code, n) => `./steps/${type === 'guides' ? '' : code.toLowerCase() + '/'}${String(n).padStart(2, '0')}.webp`;
export const stepImageRel = (dirRel, n, type = 'guides', code = '') => path.posix.join(dirRel, stepRef(type, code, n));
export function saveFile(rel, buf) { const abs = inside(ROOT, rel); writeAtomic(abs, buf); return abs; }

// عکس‌های پیش‌نویس (shoot و frames)
export function listDrafts(code) {
  const out = [];
  for (const kind of ['shots', 'frames']) {
    const dir = path.join(ROOT, 'drafts', kind, code);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).sort()) {
      if (!/\.(webp|png|jpe?g)$/i.test(f) || /^raw-/.test(f)) continue;
      const rel = toPosix(path.join('drafts', kind, code, f));
      out.push({ kind, file: f, rel, preview: `/api/file?p=${encodeURIComponent(rel)}`, mtime: fs.statSync(path.join(dir, f)).mtimeMs });
    }
  }
  return out;
}
export function readDraft(rel) {
  if (!/^drafts\/(shots|frames)\/[\w.-]+\/[^/]+$/.test(rel)) throw httpError(400, 'مسیر پیش‌نویس نامعتبر است');
  const abs = inside(ROOT, rel);
  if (!fs.existsSync(abs)) throw httpError(404, 'عکس پیش‌نویس پیدا نشد');
  return fs.readFileSync(abs);
}

// ---------- پیوست‌ها (تعهدنامه، چک‌لیست، فرم) ----------
const ATT_EXT = ['.txt', '.md', '.docx', '.pdf'];
export const ATT_KINDS = { checklist: 'چک‌لیست', pledge: 'تعهدنامه', form: 'فرم', other: 'سایر' };
export const attDirRel = (code) => `public/attachments/${code}`;
export function listAttachments(code) {
  const m = readJson(path.join(ROOT, attDirRel(code), 'manifest.json'), { items: [] });
  return m.items.map((x) => ({ ...x, url: `/api/file?p=${encodeURIComponent(`${attDirRel(code)}/${x.file}`)}` }));
}
export function saveAttachment(code, { name, title, kind, downloadable }, buf) {
  const ext = path.extname(name).toLowerCase();
  if (!ATT_EXT.includes(ext)) throw httpError(415, `فقط این فرمت‌ها پذیرفته می‌شود: ${ATT_EXT.join(' ')}`);
  if (buf.length > 20 * 1024 * 1024) throw httpError(413, 'حجم فایل بیش از ۲۰ مگابایت است');
  if (!buf.length) throw httpError(400, 'فایل خالی است');
  const file = safeName(path.basename(name, ext)) + ext;
  const manifestRel = `${attDirRel(code)}/manifest.json`;
  const m = readJson(path.join(ROOT, manifestRel), { schema: 1, items: [] });
  const entry = { file, title: String(title || path.basename(name, ext)).slice(0, 120), kind: ATT_KINDS[kind] ? kind : 'other', downloadable: downloadable !== false, size: buf.length, added: nowIso() };
  m.items = m.items.filter((x) => x.file !== file).concat(entry);
  return { files: [`${attDirRel(code)}/${file}`, manifestRel], commit: () => { saveFile(`${attDirRel(code)}/${file}`, buf); writeJson(path.join(ROOT, manifestRel), m); return entry; } };
}
export function removeAttachment(code, file) {
  const manifestRel = `${attDirRel(code)}/manifest.json`;
  const m = readJson(path.join(ROOT, manifestRel), { schema: 1, items: [] });
  if (!m.items.some((x) => x.file === file)) throw httpError(404, 'پیوست پیدا نشد');
  return { files: [`${attDirRel(code)}/${file}`, manifestRel], commit: () => { m.items = m.items.filter((x) => x.file !== file); fs.rmSync(inside(ROOT, `${attDirRel(code)}/${file}`), { force: true }); writeJson(path.join(ROOT, manifestRel), m); } };
}

// ---------- فیلم‌های بارگذاری‌شده (برای گرفتن عکس مرحله‌ها) ----------
export const VIDEO_DIR = path.join(DATA, 'uploads', 'videos');
export function saveVideo(code, name, readable) {
  const ext = path.extname(name).toLowerCase();
  if (!['.mp4', '.webm', '.mov', '.mkv'].includes(ext)) throw httpError(415, 'فرمت فیلم باید mp4، webm، mov یا mkv باشد');
  fs.mkdirSync(VIDEO_DIR, { recursive: true });
  const file = `${code}-${Date.now()}${ext}`;
  return { file, abs: path.join(VIDEO_DIR, file), stream: fs.createWriteStream(path.join(VIDEO_DIR, file)) };
}
export function listVideos(code) {
  try {
    return fs.readdirSync(VIDEO_DIR).filter((f) => f.startsWith(`${code}-`)).sort().reverse().map((f) => ({ file: f, size: fs.statSync(path.join(VIDEO_DIR, f)).size, preview: `/api/file?p=${encodeURIComponent(`dashboard/.data/uploads/videos/${f}`)}` }));
  } catch { return []; }
}

// ---------- ضبط تصویر از صفحه‌نمایش: ذخیره‌ی فوری، تشخیص عکس تکراری ----------
// اثر انگشت بصری (dHash، ۶۴ بیت): دو عکسِ تقریباً یکسان فاصله‌ی کمی دارند
export async function dhash(buf) {
  if (!sharp) return null;
  const px = await sharp(buf, { failOn: 'none' }).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let bits = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += px[y * 9 + x] > px[y * 9 + x + 1] ? '1' : '0';
  return BigInt('0b' + bits).toString(16).padStart(16, '0');
}
export function hashDistance(a, b) {
  if (!a || !b) return 64;
  let x = BigInt('0x' + a) ^ BigInt('0x' + b), n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}
export const DUP_DISTANCE = 6;      // ≤ ۶ از ۶۴ بیت = «شبیه/تکراری»

export async function saveCapture(code, buf) {
  const out = await processImage(buf);
  const d = new Date(); const p2 = (n) => String(n).padStart(2, '0');
  const name = `cap-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}-${Math.random().toString(36).slice(2, 6)}.webp`;
  const rel = `drafts/shots/${code}/${name}`;
  saveFile(rel, out.buf);
  return { rel, preview: `/api/file?p=${encodeURIComponent(rel)}`, hash: await dhash(out.buf), width: out.width, height: out.height };
}
const hashCache = new Map();
async function hashOf(rel) {
  const abs = inside(ROOT, rel); const st = fs.statSync(abs); const k = `${rel}:${st.mtimeMs}`;
  if (!hashCache.has(k)) hashCache.set(k, await dhash(fs.readFileSync(abs)));
  return hashCache.get(k);
}
// اثر انگشت عکس مرحله‌های فعلی و عکس‌های پیش‌نویس این راهنما
export async function existingHashes(code, dirRel, stepImages) {
  const steps = {}, drafts = {};
  for (const [n, img] of Object.entries(stepImages)) { const rel = toPosix(path.join(dirRel, img)); try { steps[n] = await hashOf(rel); } catch { /* ignore */ } }
  for (const d of listDrafts(code)) { try { drafts[d.rel] = await hashOf(d.rel); } catch { /* ignore */ } }
  return { steps, drafts };
}
export function deleteDraft(rel) {
  if (!/^drafts\/(shots|frames)\/[\w.-]+\/[^/]+$/.test(rel)) throw httpError(400, 'مسیر پیش‌نویس نامعتبر است');
  fs.rmSync(inside(ROOT, rel), { force: true });
}
