// خلاصه برای هوش مصنوعی، به‌روزرسانی PROJECT.md و ثبت نسخه (semver)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, DATA, DASH } from './store.mjs';
import { httpError, writeAtomic, readJson } from './util.mjs';
import * as content from './content.mjs';
import * as snaps from './snapshots.mjs';
import { readLog, LOG_SCHEMA } from './log.mjs';
import { listTouched } from './touched.mjs';

const B = '<!-- dashboard:begin -->', E = '<!-- dashboard:end -->';
const pkgPath = path.join(ROOT, 'package.json');
export const projectVersion = () => readJson(pkgPath, {}).version ?? '0.0.0';

export async function buildSummary() {
  const items = content.listItems();
  const guides = items.filter((i) => i.type === 'guides');
  const q = (x) => guides.filter((g) => g.quality === x).length;
  const tonePending = guides.filter((g) => g.tone === 'pending');
  const withImg = guides.filter((g) => g.steps.withImage > 0).length;
  const log = readLog({ limit: 25 });
  const touched = Object.keys(listTouched());
  const lines = [
    `# وضعیت پروژه‌ی کافی‌نت‌یار (ساخته‌شده خودکار توسط داشبورد)`,
    `- نسخه‌ی پروژه: ${projectVersion()} · تاریخ: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} (UTC) · schema لاگ: ${LOG_SCHEMA}`,
    `- راهنماها: ${guides.length} (🔴 ${q('draft')} · 🟡 ${q('verified-text')} · 🟢 ${q('verified-visual')})`,
    `- لحن: ${content.toneKnown() ? `${guides.length - tonePending.length} کاربرمحور، ${tonePending.length} هنوز اپراتوری` : 'سنجیده نشد'}`,
    `- راهنماهای دارای حداقل یک عکس مرحله: ${withImg}`,
    `- قوانین: ${items.filter((i) => i.type === 'laws').length} (تأییدشده: ${items.filter((i) => i.type === 'laws' && i.quality !== 'draft').length}) · مقاله‌ها: ${items.filter((i) => i.type === 'articles').length}`,
    `- موارد تازه/تغییرکرده‌ی ندیده: ${items.filter((i) => i.flags.isNew || i.flags.changed).map((i) => i.code).join('، ') || 'ندارد'}`,
    `- فایل‌های تغییرکرده‌ی هنوز ارسال‌نشده به گیت‌هاب: ${touched.length}`,
    `- نسخه‌های پشتیبان موجود: ${snaps.list().length}`,
    '',
    '## آخرین رویدادها (جدیدترین بالا)',
    ...(log.length ? log.map((e) => `- ${e.time.slice(0, 16).replace('T', ' ')} · ${e.actor} · ${e.action}${e.itemCode ? ` · ${e.itemCode}` : ''}${e.result && e.result !== 'ok' ? ` · ${e.result}` : ''}${e.summary ? ` — ${e.summary}` : ''}`) : ['- هنوز رویدادی ثبت نشده']),
    '',
    '## موج اول بازبینی (طبق docs/REVIEW-TRACKER.md)',
    ...['VEH-002', 'VEH-003', 'VEH-001', 'POL-001', 'POL-002', 'POL-013', 'POL-003', 'POL-006', 'JUD-001', 'JUD-002', 'INS-002', 'INS-008', 'TAX-011', 'TAX-001', 'WEL-003', 'REA-001', 'DIG-011', 'BNK-003', 'CORE-029', 'CORE-001'].map((c) => { const g = guides.find((x) => x.code === c); return g ? `- ${c}: ${g.quality === 'draft' ? '🔴' : g.quality === 'verified-text' ? '🟡' : '🟢'} · لحن ${g.tone === 'pending' ? '⏳' : '✅'} · عکس ${g.steps.withImage}/${g.steps.total}` : `- ${c}: پیدا نشد`; }),
    '',
    '> قاعده: 🟡 فقط بعد از تطبیق واقعی با سامانه‌ی رسمی و فقط وقتی لحن کاربرمحور باشد. جزئیات: PROJECT.md',
  ];
  const md = lines.join('\n');
  writeAtomic(path.join(DATA, 'ai-handoff.md'), md);
  return md;
}

export async function applySummaryToProject() {
  const f = path.join(ROOT, 'PROJECT.md');
  if (!fs.existsSync(f)) throw httpError(404, 'فایل PROJECT.md پیدا نشد');
  const snap = snaps.create({ label: 'به‌روزرسانی خودکار PROJECT.md', files: ['PROJECT.md'] });
  const md = (await buildSummary()).replace(/^# .*\n/, '');
  let raw = fs.readFileSync(f, 'utf8'); const nl = raw.includes('\r\n') ? '\r\n' : '\n';
  const block = `${B}${nl}${md.replace(/\n/g, nl)}${nl}${E}`;
  if (raw.includes(B) && raw.includes(E)) raw = raw.replace(new RegExp(`${B}[\\s\\S]*?${E}`), () => block);
  else if (/^## ۵\./m.test(raw)) raw = raw.replace(/^## ۵\./m, () => `${block}${nl}${nl}## ۵.`);
  else raw += `${nl}${nl}${block}${nl}`;
  writeAtomic(f, raw);
  return { ok: true, snapshotId: snap.id };
}

const bump = (v, level) => {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v); if (!m) throw httpError(400, 'نسخه‌ی فعلی درست نیست');
  let [a, b, c] = m.slice(1).map(Number);
  if (level === 'major') { a++; b = 0; c = 0; } else if (level === 'minor') { b++; c = 0; } else { c++; }
  return `${a}.${b}.${c}`;
};

export function suggestBump() {
  const touched = Object.keys(listTouched());
  const log = readLog({ limit: 300 });
  const major = touched.some((p) => /content\.config\.ts$|^src\/data\/categories\.json$/.test(p));
  const minor = touched.some((p) => /^src\/data\/site\.json$/.test(p)) || log.some((e) => e.action === 'command' && /features/.test(JSON.stringify(e.params ?? '')));
  const level = major ? 'major' : minor ? 'minor' : 'patch';
  const why = { major: 'ساختار فیلدها یا آدرس‌ها تغییر کرده (به سئو آسیب می‌زند؛ مطمئن شوید لازم بوده)', minor: 'قابلیت یا بخش تازه‌ای روشن/تغییر کرده', patch: 'فقط اصلاح متن، عکس یا وضعیت 🟡/🟢' }[level];
  return { current: projectVersion(), level, next: bump(projectVersion(), level), why, touchedCount: touched.length };
}

export function bumpVersion(level, notes) {
  if (!['patch', 'minor', 'major'].includes(level)) throw httpError(400, 'سطح نسخه نامعتبر است');
  const raw = fs.readFileSync(pkgPath, 'utf8');
  const cur = /"version":\s*"([^"]+)"/.exec(raw)?.[1];
  if (!cur) throw httpError(422, 'در package.json فیلد version پیدا نشد');
  const next = bump(cur, level);
  writeAtomic(pkgPath, raw.replace(/("version":\s*")[^"]+(")/, `$1${next}$2`));
  const date = new Date().toISOString().slice(0, 10);
  const items = String(notes ?? '').split('\n').map((s) => s.trim()).filter(Boolean).map((s) => `- ${s.replace(/^[-•]\s*/, '')}`);
  const entry = `## [${next}] — ${date}\n### تغییر\n${items.length ? items.join('\n') : '- به‌روزرسانی محتوا از داشبورد'}\n\n`;
  const cl = path.join(ROOT, 'CHANGELOG.md');
  if (fs.existsSync(cl)) { let c = fs.readFileSync(cl, 'utf8'); c = /^## \[/m.test(c) ? c.replace(/^## \[/m, () => entry + '## [') : c + '\n' + entry; writeAtomic(cl, c); }
  const pj = path.join(ROOT, 'PROJECT.md');
  if (fs.existsSync(pj)) { const p = fs.readFileSync(pj, 'utf8').replace(/(\*\*نسخه‌ی پروژه:\s*)[\d.]+(\*\*)/, `$1${next}$2`); writeAtomic(pj, p); }
  return { from: cur, to: next, level };
}
