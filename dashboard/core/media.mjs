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

// BlockList شکل‌های IPv4 داخل IPv6 (مثل ::ffff:7f00:1) را هم می‌شناسد
const PRIVATE = new net.BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) PRIVATE.addSubnet(ip, bits, 'ipv4');
for (const [ip, bits] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) PRIVATE.addSubnet(ip, bits, 'ipv6');
export const privateIp = (ip) => PRIVATE.check(ip, net.isIPv4(ip) ? 'ipv4' : 'ipv6');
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

// کادر، فلش و شماره. فقط عدد وارد SVG می‌شود، نه متن کاربر.
function marksSvg(marks, W, H) {
  const px = (v, size) => Math.round(Math.min(1, Math.max(0, Number(v) || 0)) * size);
  const sw = Math.max(3, Math.round(W / 250)), r = Math.max(13, Math.round(W / 45));
  let n = 0; const out = [];
  for (const m of marks) {
    const x = px(m.x, W), y = px(m.y, H);
    if (m.kind === 'box') out.push(`<rect x="${x}" y="${y}" width="${px(m.w, W)}" height="${px(m.h, H)}" fill="none" stroke="#e11d48" stroke-width="${sw}"/>`);
    else if (m.kind === 'arrow') {
      const x2 = px(m.x2, W), y2 = px(m.y2, H), a = Math.atan2(y2 - y, x2 - x), len = sw * 5;
      const head = [-0.45, 0.45].map((d) => `${x2 - len * Math.cos(a + d)},${y2 - len * Math.sin(a + d)}`).join(' ');
      out.push(`<line x1="${x}" y1="${y}" x2="${x2 - len * 0.6 * Math.cos(a)}" y2="${y2 - len * 0.6 * Math.sin(a)}" stroke="#e11d48" stroke-width="${sw}"/><polygon points="${x2},${y2} ${head}" fill="#e11d48"/>`);
    } else if (m.kind === 'num') out.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="#e11d48"/><text x="${x}" y="${y + r * 0.38}" font-family="sans-serif" font-weight="bold" font-size="${r * 1.1}" text-anchor="middle" fill="#fff">${++n}</text>`);
  }
  return out.length ? `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${out.join('')}</svg>` : null;
}

// پردازش: چرخش خودکار، کوچک‌کردن، تار کردن ناحیه‌های انتخابی، webp
export async function processImage(buf, { blur = [], maxWidth = 1280 } = {}) {
  if (!sharp) throw httpError(500, 'بسته‌ی sharp نصب نیست. یک‌بار «npm install» را در پوشه‌ی پروژه بزنید.');
  let img = sharp(buf, { failOn: 'none' }).rotate().resize({ width: maxWidth, withoutEnlargement: true });
  let { data, info } = await img.toBuffer({ resolveWithObject: true });
  const marks = (blur ?? []).slice(0, 30);
  const regions = marks.filter((r) => !r.kind || r.kind === 'blur').map((r) => ({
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
  const svg = marksSvg(marks, info.width, info.height);
  if (svg) data = await sharp(data).composite([{ input: Buffer.from(svg), left: 0, top: 0 }]).toBuffer();
  // برش در آخر؛ تار و علامت‌ها روی عکس کامل حساب شده‌اند
  const c = marks.find((r) => r.kind === 'crop');
  if (c) {
    const clamp = (v, max) => Math.min(max, Math.max(0, Math.round(Number(v) * max) || 0));
    const left = clamp(c.x, info.width - 16), top = clamp(c.y, info.height - 16);
    const width = Math.max(16, Math.min(clamp(c.w, info.width), info.width - left)), height = Math.max(16, Math.min(clamp(c.h, info.height), info.height - top));
    data = await sharp(data).extract({ left, top, width, height }).toBuffer();
    info = { ...info, width, height };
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
export function saveAttachment(code, { name, title, kind, downloadable, description }, buf) {
  const ext = path.extname(name).toLowerCase();
  if (!ATT_EXT.includes(ext)) throw httpError(415, `فقط این فرمت‌ها پذیرفته می‌شود: ${ATT_EXT.join(' ')}`);
  if (buf.length > 20 * 1024 * 1024) throw httpError(413, 'حجم فایل بیش از ۲۰ مگابایت است');
  if (!buf.length) throw httpError(400, 'فایل خالی است');
  const file = safeName(path.basename(name, ext)) + ext;
  const manifestRel = `${attDirRel(code)}/manifest.json`;
  const m = readJson(path.join(ROOT, manifestRel), { schema: 1, items: [] });
  const entry = { file, title: String(title || path.basename(name, ext)).slice(0, 120), kind: ATT_KINDS[kind] ? kind : 'other', downloadable: downloadable !== false, size: buf.length, added: nowIso(), description: String(description ?? '').trim().slice(0, 400) };
  m.items = m.items.filter((x) => x.file !== file).concat(entry);
  return { files: [`${attDirRel(code)}/${file}`, manifestRel], commit: () => { saveFile(`${attDirRel(code)}/${file}`, buf); writeJson(path.join(ROOT, manifestRel), m); return entry; } };
}
export function updateAttachment(code, file, { title, description, downloadable }) {
  const manifestRel = `${attDirRel(code)}/manifest.json`;
  const m = readJson(path.join(ROOT, manifestRel), { schema: 1, items: [] });
  const x = m.items.find((i) => i.file === file);
  if (!x) throw httpError(404, 'پیوست پیدا نشد');
  return { files: [manifestRel], commit: () => {
    if (String(title ?? '').trim()) x.title = String(title).trim().slice(0, 120);
    if (description !== undefined) x.description = String(description).trim().slice(0, 400);
    if (downloadable !== undefined) x.downloadable = !!downloadable;
    writeJson(path.join(ROOT, manifestRel), m);
  } };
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
