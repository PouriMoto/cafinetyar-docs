// نسخه‌ی پشتیبان پیش از هر تغییر + بازگردانی (پایه‌ی toast «بازگردانی»)
import fs from 'node:fs';
import path from 'node:path';
import { DATA, ROOT } from './store.mjs';
import { inside, rid, readJson, writeJson, nowIso, walk, sha1, toPosix } from './util.mjs';

const SNAP = path.join(DATA, 'snapshots');
const KEEP = 60;

const stamp = () => new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);

// حالت فایل‌ها: فقط همین فایل‌ها (ویرایش‌های کوچک). حالت پوشه‌ها: برای دستورهای ترمینالی.
export function create({ label, files = [], dirs = [], actor = 'dashboard' }) {
  const id = `${stamp()}-${rid(2)}`;
  const base = path.join(SNAP, id);
  fs.mkdirSync(base, { recursive: true });
  const meta = { id, label, actor, time: nowIso(), files: [], dirs: [] };
  for (const rel of files) {
    const abs = inside(ROOT, rel);
    const existed = fs.existsSync(abs) && fs.statSync(abs).isFile();
    meta.files.push({ rel: toPosix(rel), existed });
    if (existed) { const dst = path.join(base, 'f', rel); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(abs, dst); }
  }
  for (const rel of dirs) {
    const abs = inside(ROOT, rel);
    const existed = fs.existsSync(abs);
    const isFile = existed && fs.statSync(abs).isFile();
    meta.dirs.push({ rel: toPosix(rel), existed, isFile });
    if (existed) { const dst = path.join(base, 'd', rel); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.cpSync(abs, dst, { recursive: true }); }
  }
  writeJson(path.join(base, 'meta.json'), meta);
  prune();
  return meta;
}

export function list() {
  try {
    return fs.readdirSync(SNAP).sort().reverse()
      .map((id) => readJson(path.join(SNAP, id, 'meta.json'), null)).filter(Boolean);
  } catch { return []; }
}
function prune() {
  const ids = fs.existsSync(SNAP) ? fs.readdirSync(SNAP).sort() : [];
  for (const id of ids.slice(0, Math.max(0, ids.length - KEEP))) fs.rmSync(path.join(SNAP, id), { recursive: true, force: true });
}

// بازگردانی. پیش از آن از وضعیت فعلی هم نسخه می‌گیرد تا خودِ بازگردانی هم برگشت‌پذیر باشد.
export function restore(id, actor = 'dashboard') {
  if (!/^[\w-]+$/.test(id)) throw Object.assign(new Error('شناسه‌ی نسخه نامعتبر است'), { status: 400 });
  const base = path.join(SNAP, id);
  const meta = readJson(path.join(base, 'meta.json'), null);
  if (!meta) throw Object.assign(new Error('این نسخه‌ی پشتیبان پیدا نشد (شاید قدیمی بوده و پاک شده)'), { status: 404 });
  const before = create({ label: `پیش از بازگردانی «${meta.label}»`, files: meta.files.map((f) => f.rel), dirs: meta.dirs.map((d) => d.rel), actor });
  for (const f of meta.files) {
    const abs = inside(ROOT, f.rel);
    if (f.existed) { fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.copyFileSync(path.join(base, 'f', f.rel), abs); }
    else fs.rmSync(abs, { force: true });
  }
  for (const d of meta.dirs) {
    const abs = inside(ROOT, d.rel);
    fs.rmSync(abs, { recursive: true, force: true });
    if (d.existed) { fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.cpSync(path.join(base, 'd', d.rel), abs, { recursive: true }); }
  }
  return { restored: meta, undoId: before.id };
}

// بعد از اجرای یک دستور: چه فایل‌هایی نسبت به نسخه‌ی پشتیبان عوض شد؟
export function changedSince(id) {
  const base = path.join(SNAP, id);
  const meta = readJson(path.join(base, 'meta.json'), null);
  if (!meta) return [];
  const out = [];
  const hashOf = (p) => { try { return sha1(fs.readFileSync(p)); } catch { return null; } };
  for (const d of meta.dirs) {
    const snapRoot = path.join(base, 'd', d.rel), live = inside(ROOT, d.rel);
    const a = new Map(), b = new Map();
    const collect = (root, rel0, into) => {
      if (!fs.existsSync(root)) return;
      if (fs.statSync(root).isFile()) { into.set(rel0, hashOf(root)); return; }
      for (const f of walk(root)) into.set(toPosix(path.join(rel0, path.relative(root, f))), hashOf(f));
    };
    collect(snapRoot, d.rel, a); collect(live, d.rel, b);
    for (const [k, v] of b) if (a.get(k) !== v) out.push(k);
    for (const k of a.keys()) if (!b.has(k)) out.push(k);
  }
  return out;
}
