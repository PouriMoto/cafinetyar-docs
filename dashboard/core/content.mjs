// خواندن/نوشتن محتوا: فهرست، تشخیص خودکار تغییر، ویرایش دقیق فیلدها بدون بازنویسی کل فایل
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { ROOT, DATA, config } from './store.mjs';
import { readJson, writeJson, sha1, toPosix, inside, httpError, walk, writeAtomic } from './util.mjs';
import * as snaps from './snapshots.mjs';
import * as media from './media.mjs';
import { splitFaq } from './ai.mjs';
import * as A from '../adapters/cafinetyar/index.mjs';

export const bus = new EventEmitter();
const { yaml } = A.loaders(ROOT);
const items = new Map();                       // "type:code" -> item
let tonePending = null;                        // Set | null
const SEEN = path.join(DATA, 'seen.json');
let seen = readJson(SEEN, null);

export const splitFm = (raw) => {
  const m = /^---(\r?\n)([\s\S]*?)(\r?\n)---(\r?\n|$)/.exec(raw);
  if (!m) return null;
  const s = 3 + m[1].length;
  return { eol: m[1], fm: m[2], before: raw.slice(0, s), close: raw.slice(s + m[2].length, m[0].length), body: raw.slice(m[0].length) };
};
const join = (p, fm, body = p.body) => p.before + fm + p.close + body;
const parseFm = (fm) => yaml.load(fm, { schema: yaml.JSON_SCHEMA }) ?? {};
const keyOf = (type, code) => `${type}:${code}`;
export const PLACEHOLDER = 'متن این مرحله را بنویسید';

// مرحله‌ی شماره‌دار تازه را به انتهای بخش «مراحل» اضافه می‌کند (فقط وقتی عکس بیشتر از مرحله‌هاست)
export function appendBodySteps(body, count) {
  const nl = body.includes('\r\n') ? '\r\n' : '\n';
  const lines = body.split(/\r?\n/);
  const h = lines.findIndex((l) => /^##\s/.test(l) && /مراحل/.test(l));
  if (h < 0) throw httpError(422, 'در این راهنما بخش «## مراحل …» پیدا نشد؛ مرحله‌ی تازه اضافه نمی‌شود.');
  let end = lines.findIndex((l, i) => i > h && /^##\s/.test(l)); if (end < 0) end = lines.length;
  let last = end - 1; while (last > h && lines[last].trim() === '') last--;
  let n = lines.slice(h, end).filter((l) => /^\d+\.\s/.test(l) || /^:{3,4}step\[/.test(l)).length;
  const add = []; for (let i = 0; i < count; i++) add.push(`${++n}. ⚠️ ${PLACEHOLDER}`);
  lines.splice(last + 1, 0, ...add);
  return lines.join(nl);
}

// ---------- ویرایش دقیق فرانت‌مَتر (فقط همان خط/بلوک؛ بقیه بدون تغییر) ----------
export function setScalar(fm, key, value, eol) {
  const line = typeof value === 'boolean' ? `${key}: ${value}` : `${key}: ${JSON.stringify(String(value))}`;
  const re = new RegExp(`^${key}:[^\\n]*(?:\\n[ \\t]+[^\\n]*)*`, 'm');
  return re.test(fm) ? fm.replace(re, line) : fm + eol + line;
}
export function setBlock(fm, key, value, eol) {
  const lines = fm.split(/\r?\n/);
  const i = lines.findIndex((l) => new RegExp(`^${key}:`).test(l));
  let dumped = '';
  if (value != null && !(Array.isArray(value) && !value.length)) dumped = yaml.dump({ [key]: value }, { lineWidth: -1, indent: 2, noRefs: true, schema: yaml.JSON_SCHEMA }).replace(/\n$/, '').replace(/^(\s*(?:- )?)'n':/gm, '$1n:').replace(/^(\s*(?:- )?[\w]+: )(\d{4}-\d{2}-\d{2})$/gm, '$1"$2"');   // تاریخ بدون گیومه، ساخت سایت را می‌شکست   // js-yaml، کلید n را از ترس YAML 1.1 نقل‌قول می‌کند؛ در پروژه همیشه n: بوده
  else if (Array.isArray(value)) dumped = `${key}: []`;
  const newLines = dumped ? dumped.split('\n') : [];
  if (i < 0) return newLines.length ? [...lines, ...newLines].join(eol) : fm;
  let j = i + 1;
  while (j < lines.length && /^(\s|-\s)/.test(lines[j])) j++;
  lines.splice(i, j - i, ...newLines);
  return lines.join(eol);
}

// ---------- پیدا کردن فایل‌ها ----------
function filesOf(type) {
  const t = config.types[type];
  const dir = path.join(ROOT, t.dir);
  if (!fs.existsSync(dir)) return [];
  if (t.nested) return walk(dir, { filter: (p) => path.basename(p) === 'index.md' });
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md') && !/^readme/i.test(f)).map((f) => path.join(dir, f));
}

async function readItem(type, abs) {
  const raw = fs.readFileSync(abs, 'utf8');
  const rel = toPosix(path.relative(ROOT, abs));
  const base = { type, file: rel, hash: sha1(raw), mtime: fs.statSync(abs).mtimeMs, errors: [] };
  const p = splitFm(raw);
  if (!p) return { ...base, code: path.basename(type === 'guides' ? path.dirname(abs) : abs, '.md'), title: '(فایل بدون اطلاعات صفحه)', errors: ['بالای فایل بخش --- اطلاعات --- پیدا نشد'] };
  let fm;
  try { fm = parseFm(p.fm); } catch (e) { return { ...base, code: path.basename(path.dirname(abs)), title: '(اطلاعات صفحه خراب است)', errors: [`ساختار اطلاعات صفحه خراب است: ${String(e.message).split('\n')[0]}`] }; }
  const code = String(fm.code ?? path.basename(type === 'guides' ? path.dirname(abs) : abs, '.md'));
  const bodySteps = await A.stepsOf(ROOT, p.body);
  const steps = Array.isArray(fm.steps) ? fm.steps : [];
  return {
    ...base, code, title: fm.title ?? code, category: fm.category ?? fm.group ?? '', priority: fm.priority ?? '',
    quality: type === 'guides' ? (fm.quality ?? 'draft') : (fm.verified ? 'verified-text' : 'draft'),
    delivery: fm.delivery ?? '', kind: fm.kind ?? '',
    steps: { total: bodySteps.length, withImage: steps.filter((s) => s.image || s.imageUrl).length, withHint: steps.filter((s) => s.hint).length },
    hasVideo: !!fm.video, updated: fm.updated ?? '', slug: String(fm.slug ?? path.basename(abs, '.md')),
  };
}

export async function scanAll() {
  items.clear();
  for (const type of Object.keys(config.types)) {
    for (const f of filesOf(type)) { try { const it = await readItem(type, f); items.set(keyOf(type, it.code), it); } catch (e) { /* فایل ناخوانا */ } }
  }
  if (!seen) { seen = { init: true, h: {} }; for (const [k, it] of items) seen.h[k] = it.hash; writeJson(SEEN, seen); }
  await refreshTone();
  bus.emit('items', { all: true });
}

export async function refreshTone() {
  tonePending = await A.toneStatus(ROOT);
  for (const it of items.values()) if (it.type === 'guides') it.tone = tonePending ? (tonePending.has(it.code) ? 'pending' : 'done') : null;
}

export function listItems(type) {
  const out = [];
  for (const [k, it] of items) {
    if (type && it.type !== type) continue;
    const h = seen?.h?.[k];
    out.push({ ...it, flags: { isNew: !h, changed: !!h && h !== it.hash } });
  }
  return out.sort((a, b) => a.code.localeCompare(b.code));
}
export function markSeen(type, code) {
  const k = keyOf(type, code), it = items.get(k);
  if (!it) return;
  seen.h[k] = it.hash; writeJson(SEEN, seen);
}
export function markAllSeen() { for (const [k, it] of items) seen.h[k] = it.hash; writeJson(SEEN, seen); }
export const toneKnown = () => tonePending !== null;

// ---------- تماشای پوشه‌ها ----------
const sigs = new Map();
function pollSignatures() {
  const now = new Map();
  for (const type of Object.keys(config.types)) for (const f of filesOf(type)) { try { const st = fs.statSync(f); now.set(`${type}|${f}`, `${st.mtimeMs}:${st.size}`); } catch { /* ignore */ } }
  if (sigs.size) {
    for (const [k, v] of now) if (sigs.get(k) !== v) dirty.add(k);
    for (const k of sigs.keys()) if (!now.has(k)) dirty.add(k);
    if (dirty.size) { clearTimeout(debounce); debounce = setTimeout(flushDirty, 100); }
  }
  sigs.clear(); for (const [k, v] of now) sigs.set(k, v);
}
let debounce = null; const dirty = new Set();
export function startWatching() {
  pollSignatures(); setInterval(pollSignatures, 3000).unref();
  for (const type of Object.keys(config.types)) {
    const dir = path.join(ROOT, config.types[type].dir);
    if (!fs.existsSync(dir)) continue;
    try {
      fs.watch(dir, { recursive: true }, (ev, name) => {
        if (!name || name.endsWith('.tmp') || !name.endsWith('.md')) return;
        dirty.add(`${type}|${path.join(dir, name)}`);
        clearTimeout(debounce);
        debounce = setTimeout(flushDirty, 350);
      });
    } catch (e) { console.warn('⚠️ تماشای پوشه ممکن نشد:', dir, e.message); }
  }
}
async function flushDirty() {
  const batch = [...dirty]; dirty.clear();
  const changed = [];
  for (const entry of batch) {
    const [type, abs] = entry.split('|');
    const isIndex = config.types[type].nested ? path.basename(abs) === 'index.md' : true;
    if (!isIndex) continue;
    if (fs.existsSync(abs)) {
      try { const it = await readItem(type, abs); for (const [k, v] of items) if (v.file === it.file && k !== keyOf(type, it.code)) items.delete(k); items.set(keyOf(type, it.code), it); changed.push(keyOf(type, it.code)); } catch { /* ignore */ }
    } else {
      const rel = toPosix(path.relative(ROOT, abs));
      for (const [k, v] of items) if (v.file === rel) { items.delete(k); changed.push(k); }
    }
  }
  if (changed.length) { await refreshTone(); bus.emit('items', { changed }); }
}

// ---------- جزئیات یک مورد ----------
export async function getItem(type, code) {
  const it = items.get(keyOf(type, code));
  if (!it) throw httpError(404, 'این مورد پیدا نشد');
  const abs = inside(ROOT, it.file);
  const raw = fs.readFileSync(abs, 'utf8');
  const p = splitFm(raw);
  const fm = p ? parseFm(p.fm) : {};
  const dir = toPosix(path.dirname(it.file));
  const bodySteps = await A.stepsOf(ROOT, p?.body ?? '');
  const rawSteps = stepRaw(p?.body ?? '');
  const byN = new Map((Array.isArray(fm.steps) ? fm.steps : []).map((s) => [Number(s.n), s]));
  const total = Math.max(bodySteps.length, ...[...byN.keys(), 0]);
  const steps = [];
  for (let n = 1; n <= total; n++) {
    const s = byN.get(n) ?? {};
    steps.push({ n, text: bodySteps[n - 1] ?? '', raw: rawSteps[n - 1] ?? '', image: s.image ?? null, imageUrl: s.imageUrl ?? null, alt: s.alt ?? '', hint: s.hint ?? null, preview: s.image ? `/api/file?p=${encodeURIComponent(toPosix(path.join(dir, s.image)))}` : null });
  }
  const editable = A.EDITABLE[type] ?? {};
  const fields = Object.keys(editable).map((k) => ({ key: k, label: A.FIELD_LABEL[k] ?? k, kind: editable[k], value: fm[k] ?? (editable[k] === 'b' ? false : ''), options: editable[k].startsWith('e:') ? editable[k].slice(2).split(',').map((v) => ({ value: v, label: A.ENUM_LABEL[k]?.[v] ?? v })) : undefined }));
  const h = seen?.h?.[keyOf(type, code)];
  return {
    ...it, dir, fields, steps, video: fm.video ?? null, faq: fm.faq ?? [], tools: fm.tools ?? [], allTools: fs.readdirSync(path.join(ROOT, 'src/data/tools')).filter((f) => f.endsWith('.md')).map((f) => ({ slug: f.slice(0, -3), title: parseFm(fs.readFileSync(path.join(ROOT, 'src/data/tools', f), 'utf8').split(/^---\s*$/m)[1] ?? '').title ?? f })), official: fm.official ?? '', portal: fm.portal ?? '', title: fm.title ?? it.title, description: fm.description ?? '', quickAnswer: fm.quickAnswer ?? '', related: fm.related ?? [], laws: fm.laws ?? [], guides: fm.guides ?? [],
    bodyText: (p?.body ?? '').replace(/\r\n/g, '\n'), bodyPreview: (p?.body ?? '').slice(0, 1200), bodyLength: (p?.body ?? '').length,
    flags: { isNew: !h, changed: !!h && h !== it.hash }, tone: it.tone ?? null, toneKnown: toneKnown(),
  };
}

export const jalaliToday = (d = new Date()) => new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

// ---------- نوشتن امن: نسخه‌ی پشتیبان → نوشتن → به‌روزرسانی فهرست ----------
async function mutate(type, code, label, actor, fn, extraFiles = [], preSnap = null) {
  const it = items.get(keyOf(type, code));
  if (!it) throw httpError(404, 'این مورد پیدا نشد');
  const abs = inside(ROOT, it.file);
  const raw = fs.readFileSync(abs, 'utf8');
  const p = splitFm(raw);
  if (!p) throw httpError(422, 'فایل اطلاعات صفحه ندارد');
  const snap = preSnap ?? snaps.create({ label, files: [it.file, ...extraFiles], actor });
  const res = await fn(p, abs);
  const nextFm = typeof res === 'string' ? res : res.fm, nextBody = typeof res === 'string' ? p.body : res.body;
  if (nextFm === p.fm && nextBody === p.body) return { snapshot: snap, unchanged: true };
  // تاریخ به‌روزرسانی خودکار (شمسی، تهران)؛ اگر کاربر خودش تاریخ را عوض کرده باشد دست نمی‌خورد
  const line = (s) => s.match(/^updated:.*$/m)?.[0];
  const finalFm = line(nextFm) === line(p.fm) ? setScalar(nextFm, 'updated', jalaliToday(), p.eol) : nextFm;
  writeAtomic(abs, join(p, finalFm, nextBody));
  const fresh = await readItem(type, abs);
  items.set(keyOf(type, code), fresh);
  seen.h[keyOf(type, code)] = fresh.hash; writeJson(SEEN, seen);    // تغییر خودِ داشبورد «تغییر بیرونی» حساب نمی‌شود
  bus.emit('items', { changed: [keyOf(type, code)] });
  return { snapshot: snap, file: it.file };
}

const str = (v, max = 600) => { const s = String(v ?? '').replace(/\r/g, '').trim(); if (s.length > max) throw httpError(400, `متن بیش از ${max} نویسه است`); return s; };

export async function setCover(type, code, buf, alt, actor) {
  const it = items.get(keyOf(type, code));
  if (!it) throw httpError(404, 'این مورد پیدا نشد');
  const guide = type === 'guides';
  const name = guide ? 'cover.webp' : `${code.toLowerCase()}.webp`;
  const ref = guide ? `./${name}` : `./covers/${name}`;
  const rel = path.posix.join(path.posix.dirname(it.file), ref);
  return mutate(type, code, `تصویر شاخص ${code}`, actor, (p) => {
    fs.mkdirSync(path.dirname(inside(ROOT, rel)), { recursive: true });
    writeAtomic(inside(ROOT, rel), buf);
    return setScalar(setScalar(p.fm, 'cover', ref, p.eol), 'coverAlt', String(alt).slice(0, 200), p.eol);
  }, [rel]).then((r) => ({ ...r, rel }));
}
export async function updateBody(type, code, body, base, actor) {
  const next = String(body ?? '').replace(/\r\n/g, '\n');
  if (!next.trim()) throw httpError(400, 'متن نمی‌تواند خالی باشد');
  return mutate(type, code, `ویرایش متن ${code}`, actor, (p) => {
    if (p.body.replace(/\r\n/g, '\n') !== base) throw httpError(409, 'متن بیرون از داشبورد تغییر کرده؛ صفحه را تازه کنید');
    return { fm: p.fm, body: next.replace(/\n/g, p.eol) };
  });
}
export async function updateFaq(type, code, faq, actor) {
  const list = (Array.isArray(faq) ? faq : []).map((x) => ({ q: String(x.q ?? '').trim(), a: String(x.a ?? '').trim() })).filter((x) => x.q || x.a);
  if (list.some((x) => !x.q || !x.a)) throw httpError(400, 'هر پرسش باید هم سؤال داشته باشد هم پاسخ');
  return mutate(type, code, `ویرایش پرسش‌ها ${code}`, actor, (p) => {
    const line = `faq: ${JSON.stringify(list)}`, re = /^faq:[^\r\n]*(?:\r?\n(?:[ \t]|- )[^\r\n]*)*/m;
    const fm = re.test(p.fm) ? p.fm.replace(re, () => line) : p.fm + p.eol + line;
    parseFm(fm);
    return fm;
  });
}
export async function updateTools(type, code, tools, actor) {
  const list = (Array.isArray(tools) ? tools : []).map(String).filter((x) => /^[\w-]+$/.test(x));
  return mutate(type, code, `ابزارهای ${code}`, actor, (p) => {
    const line = `tools: ${JSON.stringify(list)}`, re = /^tools:[^\r\n]*(?:\r?\n(?:[ \t]|- )[^\r\n]*)*/m;
    const fm = re.test(p.fm) ? p.fm.replace(re, () => line) : p.fm + p.eol + line;
    parseFm(fm);
    return fm;
  });
}
export async function updateFields(type, code, input, actor) {
  const editable = A.EDITABLE[type] ?? {};
  return mutate(type, code, `ویرایش اطلاعات ${code}`, actor, (p) => {
    let fm = p.fm;
    const cur = parseFm(p.fm);
    for (const [k, v] of Object.entries(input ?? {})) {
      const kind = editable[k];
      if (!kind) throw httpError(400, `فیلد «${k}» قابل ویرایش نیست`);
      const same = (a, b) => (kind === 'b' ? !!a === !!b : String(a ?? '') === String(b ?? ''));
      if (kind === 'b') { if (same(cur[k], v)) continue; fm = setScalar(fm, k, !!v, p.eol); }
      else if (kind.startsWith('e:')) {
        if (!kind.slice(2).split(',').includes(String(v))) throw httpError(400, `مقدار «${k}» مجاز نیست`);
        if (same(cur[k], v)) continue;
        fm = setScalar(fm, k, String(v), p.eol);
      } else {
        let s = str(v, k === 'quickAnswer' ? 400 : 600);
        if (k === 'official' && s && /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s)) s = `https://${s}`;
        if (k === 'title' && s.length < 3) throw httpError(400, 'عنوان خیلی کوتاه است');
        if (k === 'official' && s && !/^https?:\/\//.test(s)) throw httpError(400, 'آدرس رسمی باید با https:// شروع شود');
        if (same(cur[k], s)) continue;
        if (s === '' && cur[k] === undefined) continue;
        fm = setScalar(fm, k, s, p.eol);
      }
    }
    return fm;
  });
}

export function validateSteps(steps, dirAbs, pending = new Set()) {
  const seenN = new Set(); const out = [];
  for (const s of steps ?? []) {
    const n = Number(s.n);
    if (!Number.isInteger(n) || n < 1) throw httpError(400, 'شماره‌ی مرحله درست نیست');
    if (seenN.has(n)) throw httpError(400, `مرحله‌ی ${n} دو بار آمده است`);
    seenN.add(n);
    const o = { n };
    if (s.image) {
      if (!/^\.\/[\w\-./]+\.(webp|png|jpe?g)$/i.test(s.image) || s.image.includes('..')) throw httpError(400, 'مسیر عکس نامعتبر است');
      if (!pending.has(s.image) && !fs.existsSync(path.join(dirAbs, s.image))) throw httpError(400, `فایل عکس مرحله ${n} پیدا نشد`);
      o.image = s.image;
    } else if (s.imageUrl) {
      if (!/^https:\/\/\S+$/.test(s.imageUrl)) throw httpError(400, 'لینک عکس باید با https:// شروع شود');
      o.imageUrl = s.imageUrl;
    }
    if (o.image || o.imageUrl) {
      const alt = str(s.alt, 200);
      if (alt.length < 3) throw httpError(400, `برای عکس مرحله ${n} «متن جایگزین» لازم است (حداقل ۳ نویسه)`);
      o.alt = alt;
    }
    if (s.hint && s.hint.text) {
      if (!['tip', 'danger'].includes(s.hint.type)) throw httpError(400, 'نوع نکته فقط tip یا danger است');
      const text = str(s.hint.text, 300);
      if (text.length < 3) throw httpError(400, 'متن نکته خیلی کوتاه است');
      o.hint = { type: s.hint.type, text };
    }
    if (o.image || o.imageUrl || o.hint) out.push(o);
  }
  return out.sort((a, b) => a.n - b.n);
}

export async function updateSteps(type, code, steps, actor, extraFiles = [], preSnap = null) {
  const it = items.get(keyOf(type, code));
  const dirAbs = path.dirname(inside(ROOT, it.file));
  const clean = validateSteps(steps, dirAbs);
  return mutate(type, code, `ویرایش مرحله‌های ${code}`, actor, (p) => setBlock(p.fm, 'steps', clean, p.eol), extraFiles, preSnap);
}

export async function updateVideo(type, code, video, actor) {
  let clean = null;
  if (video && video.provider) {
    const v = video;
    clean = { provider: v.provider };
    if (v.provider === 'aparat') { if (!/^[A-Za-z0-9]{3,16}$/.test(v.id ?? '')) throw httpError(400, 'شناسه‌ی آپارات درست نیست (بخش آخر آدرس aparat.com/v/…)'); clean.id = v.id; }
    else if (v.provider === 'mp4') { if (!v.src) throw httpError(400, 'آدرس فایل mp4 لازم است'); clean.src = str(v.src, 300); }
    else throw httpError(400, 'نوع ویدیو فقط aparat یا mp4');
    clean.title = str(v.title, 200); if (clean.title.length < 3) throw httpError(400, 'عنوان ویدیو لازم است');
    if (v.description) clean.description = str(v.description, 400);
    if (v.duration) { if (!/^PT(\d+H)?(\d+M)?(\d+S)?$/.test(v.duration)) throw httpError(400, 'مدت باید مثل PT2M30S باشد'); clean.duration = v.duration; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.uploaded ?? '')) throw httpError(400, 'تاریخ بارگذاری باید مثل 2026-12-20 باشد');
    clean.uploaded = v.uploaded;
  }
  return mutate(type, code, `ویدیوی ${code}`, actor, (p) => (clean ? setBlock(p.fm, 'video', clean, p.eol) : setBlock(p.fm, 'video', null, p.eol)));
}

export async function setQuality(type, code, value, actor) {
  if (type !== 'guides') throw httpError(400, 'وضعیت 🔴🟡🟢 فقط برای راهنماهاست');
  if (!A.QUALITIES.includes(value)) throw httpError(400, 'وضعیت نامعتبر است');
  const it = items.get(keyOf(type, code));
  if (value !== 'draft') {
    if (!toneKnown()) throw httpError(409, 'بررسی لحن انجام نشد. ابتدا دکمه‌ی «بررسی لحن» را بزنید.');
    if (it.tone === 'pending') throw httpError(409, 'متن مرحله‌های این راهنما هنوز لحن اپراتوری دارد. اول بازنویسی شود، بعد تأیید.');
  }
  if (value === 'verified-visual' && !it.steps.withImage) throw httpError(409, '🟢 یعنی راهنما عکس مرحله دارد؛ هنوز هیچ عکسی ندارد.');
  return mutate(type, code, `وضعیت ${code} ← ${value}`, actor, (p) => {
    if (value !== 'draft' && p.body.includes(PLACEHOLDER)) throw httpError(409, 'هنوز مرحله‌ای هست که متنش نوشته نشده («متن این مرحله را بنویسید»). اول متن را کامل کنید.');
    return setScalar(p.fm, 'quality', value, p.eol);
  });
}


// ---------- ثبت دسته‌ای عکس‌های ضبط‌شده در مرحله‌ها (یک نسخه‌ی پشتیبان، یک بار نوشتن) ----------
export async function assignDrafts(type, code, list, { addSteps = false } = {}, actor) {
  const it = items.get(keyOf(type, code));
  if (!it) throw httpError(404, 'این مورد پیدا نشد');
  if (!Array.isArray(list) || !list.length) throw httpError(400, 'هیچ عکسی انتخاب نشده است');
  const used = new Set();
  for (const x of list) {
    const n = Number(x.n);
    if (!Number.isInteger(n) || n < 1 || n > 80) throw httpError(400, 'شماره‌ی مرحله درست نیست');
    if (used.has(n)) throw httpError(400, `دو عکس برای مرحله‌ی ${n} انتخاب شده؛ برای هر مرحله فقط یک عکس`);
    used.add(n); x.n = n;
  }
  const dirRel = toPosix(path.dirname(it.file));
  const files = list.map((x) => media.stepImageRel(dirRel, x.n, type, code));
  const snap = snaps.create({ label: `ثبت ${list.length} عکس ضبط‌شده — ${code}`, files: [it.file, ...files], actor });
  const imgs = []; // پردازش پیش از نوشتن؛ خطا = هیچ‌چیز نوشته نمی‌شود
  for (const x of list) imgs.push((await media.processImage(media.readDraft(String(x.rel ?? '')), { blur: x.blur })).buf);
  let added = 0;
  const r = await mutate(type, code, '', actor, async (p) => {
    const cur = parseFm(p.fm);
    const total0 = (await A.stepsOf(ROOT, p.body)).length;
    const maxN = Math.max(...used);
    let body = p.body;
    if (maxN > total0) {
      if (!addSteps) throw httpError(409, `مرحله‌ی ${maxN} در متن وجود ندارد (متن ${total0} مرحله دارد). یا عکس را به مرحله‌ی دیگری بدهید یا «مرحله‌ی تازه بساز» را بزنید.`);
      added = maxN - total0; body = appendBodySteps(body, added);
    }
    for (const x of list) {
      const t = String(x.text ?? '').replace(/\s+/g, ' ').trim();
      if (!t) continue;
      const [lines, nl] = linesOf(body), b = stepBlocks(lines)[x.n - 1];
      if (b) { lines[b.start] = b.num ? b.num[1] + t : `${b.box[1]}step[${t.replace(/\]/g, ')')}]`; body = lines.join(nl); }
    }
    const texts = await A.stepsOf(ROOT, body);
    const byN = new Map((Array.isArray(cur.steps) ? cur.steps : []).map((s) => [Number(s.n), { ...s }]));
    list.forEach((x, i) => {
      const prev = byN.get(x.n) ?? { n: x.n };
      const hint = String(x.hint?.text ?? '').trim() ? { type: x.hint.type === 'danger' ? 'danger' : 'tip', text: String(x.hint.text).trim() } : prev.hint;
      byN.set(x.n, { ...prev, ...(hint ? { hint } : {}), n: x.n, image: media.stepRef(type, code, x.n), imageUrl: undefined, alt: String(x.alt ?? '').trim() || `نمایی از مرحله ${x.n}: ${(texts[x.n - 1] ?? '').replace(PLACEHOLDER, '').replace('⚠️', '').trim().slice(0, 70)}`.trim() });
    });
    const clean = validateSteps([...byN.values()], path.dirname(inside(ROOT, it.file)), new Set(list.map((x) => media.stepRef(type, code, x.n))));
    list.forEach((x, i) => media.saveFile(files[i], imgs[i]));
    return { fm: setBlock(p.fm, 'steps', clean, p.eol), body };
  }, [], snap);
  for (const x of list) if (/\/cap-[^/]+$/.test(x.rel)) { try { fs.rmSync(inside(ROOT, x.rel), { force: true }); } catch { /* ignore */ } }
  return { ...r, assigned: list.length, addedSteps: added, files };
}

// ---------- متن و جابه‌جایی مرحله‌ها ----------
function stepBlocks(lines) {
  const out = []; let inSteps = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^##\s/.test(lines[i])) inSteps = /مراحل/.test(lines[i]);
    if (!inSteps) continue;
    const num = /^(\d+\.\s+)(.*)$/.exec(lines[i]), box = /^(:{3,4})step\[(.*)\]\s*$/.exec(lines[i]);
    if (!num && !box) continue;
    let end = i + 1;
    if (box) { while (end < lines.length && lines[end].trim() !== box[1]) end++; end++; }
    else while (end < lines.length && (/^\s+\S/.test(lines[end]) || (!lines[end].trim() && /^\s+\S/.test(lines[end + 1] ?? '')))) end++;
    out.push({ start: i, end, num, box });
  }
  return out;
}
const linesOf = (body) => [body.split(/\r?\n/), body.includes('\r\n') ? '\r\n' : '\n'];
export const stepRaw = (body) => stepBlocks(linesOf(body)[0]).map((b) => (b.num ?? b.box)[2]);

export async function editStepText(type, code, n, text, actor) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (t.length < 3) throw httpError(400, 'متن مرحله خیلی کوتاه است');
  return mutate(type, code, `ویرایش متن مرحله‌ی ${n} — ${code}`, actor, (p) => {
    const [lines, nl] = linesOf(p.body), b = stepBlocks(lines)[n - 1];
    if (!b) throw httpError(404, 'این مرحله در متن پیدا نشد');
    if (b.box && t.includes(']')) throw httpError(400, 'در عنوان این مرحله نویسه‌ی ] مجاز نیست');
    lines[b.start] = b.num ? b.num[1] + t : `${b.box[1]}step[${t}]`;
    return { fm: p.fm, body: lines.join(nl) };
  });
}

export async function moveStep(type, code, from, to, actor) {
  const it = items.get(keyOf(type, code));
  if (!it) throw httpError(404, 'این مورد پیدا نشد');
  const abs = inside(ROOT, it.file), dirAbs = path.dirname(abs), p0 = splitFm(fs.readFileSync(abs, 'utf8'));
  const blocks = stepBlocks(linesOf(p0.body)[0]), count = blocks.length;
  if (![from, to].every((x) => Number.isInteger(x) && x >= 1 && x <= count) || from === to) throw httpError(400, 'جابه‌جایی نامعتبر است');
  const part = blocks.slice(Math.min(from, to) - 1, Math.max(from, to));
  if (part.some((b, i) => !!b.box !== !!part[0].box || (i && b.start < part[i - 1].end))) throw httpError(422, 'این دو مرحله ساختار متفاوتی دارند؛ جابه‌جایی انجام نشد');
  const order = blocks.map((_, i) => i + 1); order.splice(to - 1, 0, ...order.splice(from - 1, 1)); // order[جای تازه] = شماره‌ی قدیم
  const newN = (old) => (order.indexOf(old) < 0 ? old : order.indexOf(old) + 1);
  const cur = parseFm(p0.fm).steps ?? [], renames = [];
  const list = cur.map((s) => {
    const n = newN(Number(s.n)), o = { ...s, n };
    if (n !== Number(s.n) && s.image === media.stepRef(type, code, Number(s.n))) { o.image = media.stepRef(type, code, n); renames.push([path.join(dirAbs, s.image), path.join(dirAbs, o.image)]); }
    return o;
  }).sort((a, b) => a.n - b.n);
  const rel = (f) => toPosix(path.relative(ROOT, f));
  const snap = snaps.create({ label: `جابه‌جایی مرحله — ${code}`, files: [...new Set([it.file, ...renames.flat().map(rel)])], actor });
  return mutate(type, code, '', actor, (p) => {
    const [lines, nl] = linesOf(p.body), bs = stepBlocks(lines), out = [];
    let at = 0;
    bs.forEach((slot, i) => {
      const src = bs[order[i] - 1], chunk = lines.slice(src.start, src.end);
      if (slot.num) chunk[0] = slot.num[1] + src.num[2];
      out.push(...lines.slice(at, slot.start), ...chunk); at = slot.end;
    });
    out.push(...lines.slice(at));
    const data = renames.map(([a, b]) => [b, fs.readFileSync(a)]);
    renames.forEach(([a]) => fs.rmSync(a, { force: true }));
    data.forEach(([b, buf]) => fs.writeFileSync(b, buf));
    return { fm: list.length ? setBlock(p.fm, 'steps', list, p.eol) : p.fm, body: out.join(nl) };
  }, [], snap);
}

// ---------- افزودن و حذف مرحله ----------
export async function addStep(type, code, text, actor) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim() || `⚠️ ${PLACEHOLDER}`;
  return mutate(type, code, `مرحله‌ی تازه — ${code}`, actor, (p) => {
    const [lines, nl] = linesOf(p.body), blocks = stepBlocks(lines);
    if (blocks.length) {
      const last = blocks.at(-1);
      if (last.box) lines.splice(last.end, 0, `${last.box[1]}step[${t.replace(/\]/g, ')')}]`, last.box[1]);
      else lines.splice(last.end, 0, `${blocks.length + 1}. ${t}`);
      return { fm: p.fm, body: lines.join(nl) };
    }
    const h = lines.findIndex((l) => /^##\s/.test(l) && /مراحل/.test(l));
    if (h >= 0) lines.splice(h + 1, 0, '', `1. ${t}`);
    else lines.push('', '## مراحل انجام کار', '', `1. ${t}`, '');
    return { fm: p.fm, body: lines.join(nl) };
  });
}

export async function deleteStep(type, code, n, actor) {
  const it = items.get(keyOf(type, code));
  if (!it) throw httpError(404, 'این مورد پیدا نشد');
  const abs = inside(ROOT, it.file), dirAbs = path.dirname(abs), p0 = splitFm(fs.readFileSync(abs, 'utf8'));
  const count = stepBlocks(linesOf(p0.body)[0]).length;
  if (!Number.isInteger(n) || n < 1 || n > count) throw httpError(404, 'این مرحله در متن پیدا نشد');
  const cur = parseFm(p0.fm).steps ?? [], renames = [], removed = [];
  const list = [];
  for (const s of [...cur].sort((a, b) => a.n - b.n)) {
    const old = Number(s.n), o = { ...s, n: old > n ? old - 1 : old };
    const own = s.image === media.stepRef(type, code, old);
    if (old === n) { if (own) removed.push(path.join(dirAbs, s.image)); continue; }
    if (old > n && own) { o.image = media.stepRef(type, code, o.n); renames.push([path.join(dirAbs, s.image), path.join(dirAbs, o.image)]); }
    list.push(o);
  }
  const rel = (f) => toPosix(path.relative(ROOT, f));
  const snap = snaps.create({ label: `حذف مرحله‌ی ${n} — ${code}`, files: [...new Set([it.file, ...removed, ...renames.flat()].map((f) => (f === it.file ? f : rel(f))))], actor });
  return mutate(type, code, '', actor, (p) => {
    const [lines, nl] = linesOf(p.body), blocks = stepBlocks(lines), b = blocks[n - 1];
    // شماره‌ی مرحله‌های بعدی هم مرتب می‌شود
    for (const next of blocks.slice(n)) if (next.num) { const k = Number.parseInt(next.num[1], 10); if (k > 1) lines[next.start] = `${k - 1}. ${next.num[2]}`; }
    lines.splice(b.start, b.end - b.start);
    for (const f of removed) fs.rmSync(f, { force: true });
    for (const [a, z] of renames) if (fs.existsSync(a)) fs.renameSync(a, z);   // به ترتیب صعودی؛ جای مقصد خالی است
    return { fm: setBlock(p.fm, 'steps', list, p.eol), body: lines.join(nl) };
  }, [], snap);
}

// ---------- اعمال متن ساخته‌شده با هوش مصنوعی (همیشه برمی‌گردد به «پیش‌نویس») ----------
export function rawFile(type, code) {
  const it = items.get(keyOf(type, code));
  if (!it) throw httpError(404, 'این مورد پیدا نشد');
  return fs.readFileSync(inside(ROOT, it.file), 'utf8').replace(/\r\n/g, '\n');
}

// فقط کلیدهایی که فرستاده شده‌اند عوض می‌شوند (مثلاً فقط پرسش‌ها)
export async function applyGenerated(type, code, r, { force = false } = {}, actor) {
  const d = await getItem(type, code);
  const body = r.body == null ? null : splitFaq(r.body).body;
  if (body !== null) {
    if (body.length < 80) throw httpError(400, 'متن پیشنهادی خیلی کوتاه است');
    const before = (await A.stepsOf(ROOT, d.bodyText)).length, after = (await A.stepsOf(ROOT, body)).length;
    if (!force && d.steps.some((s) => s.image || s.imageUrl || s.hint) && before !== after)
      throw httpError(409, `تعداد مرحله‌ها عوض شده (${before} ← ${after}) و ممکن است عکس‌ها و نکته‌ها زیر مرحله‌ی اشتباه بیفتند.`);
  }
  return mutate(type, code, `متن هوش مصنوعی — ${code}`, actor, (p) => {
    let fm = p.fm;
    const put = (k, max) => { const v = String(r[k] ?? '').trim(); if (v) fm = setScalar(fm, k, v.slice(0, max), p.eol); };
    if (String(r.title ?? '').trim().length >= 3) put('title', 200);
    put('seoTitle', 100); put('description', 200); put('quickAnswer', 400);
    const faq = (Array.isArray(r.faq) ? r.faq : []).filter((x) => x?.q && x?.a).map((x) => ({ q: String(x.q), a: String(x.a) }));
    if (faq.length) fm = setBlock(fm, 'faq', faq, p.eol);
    fm = type === 'guides' ? setScalar(fm, 'quality', 'draft', p.eol) : setScalar(fm, 'verified', false, p.eol);
    return { fm, body: body === null ? p.body : `${p.eol}${body.replace(/\n/g, p.eol)}${p.eol}` };
  });
}

// بخش «پرسش‌های متداول» داخل متن را به فهرست پرسش‌ها می‌برد
export async function faqFromBody(type, code, actor) {
  const d = await getItem(type, code);
  const x = splitFaq(d.bodyText);
  if (x.body === d.bodyText.trim()) throw httpError(400, 'در متن بخش پرسش‌های متداول پیدا نشد');
  const faq = [...d.faq, ...x.faq.filter((n) => !d.faq.some((o) => o.q.trim() === n.q))];
  return mutate(type, code, `انتقال پرسش‌ها — ${code}`, actor, (p) => ({ fm: faq.length ? setBlock(p.fm, 'faq', faq, p.eol) : p.fm, body: `${p.eol}${x.body.replace(/\n/g, p.eol)}${p.eol}` }));
}

// فایل تازه‌ساخته‌شده را همین حالا به فهرست اضافه می‌کند
export async function register(type, rel) {
  const it = await readItem(type, inside(ROOT, rel));
  items.set(keyOf(type, it.code), it);
  seen.h[keyOf(type, it.code)] = it.hash; writeJson(SEEN, seen);
  await refreshTone();
  bus.emit('items', { changed: [keyOf(type, it.code)] });
  return it;
}
export const hasCode = (type, code) => items.has(keyOf(type, code));
