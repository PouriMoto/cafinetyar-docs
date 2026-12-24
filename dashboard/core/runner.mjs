// اجرای دستورهای پروژه با دکمه (بدون ترمینال): فقط فهرست مجاز، بدون shell، خروجی زنده
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import { ROOT, config, browserEnv, getSettings } from './store.mjs';
import { readJson, httpError, rid, nowIso } from './util.mjs';
import * as snaps from './snapshots.mjs';
import { addTouched } from './touched.mjs';
import { logEvent } from './log.mjs';
import { VIDEO_DIR } from './media.mjs';

const jobs = new Map();
const pkg = () => readJson(path.join(ROOT, 'package.json'), { scripts: {} });
const stripAnsi = (s) => s.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '');
const CODE_RE = /^[A-Z]{2,5}-\d{3}$/;

export function listCommands() {
  const cj = readJson(path.join(ROOT, 'tools', 'commands.json'), { groups: [] });
  const scripts = pkg().scripts ?? {};
  const info = (s, extra = {}) => ({ script: s, ...config.commands[s], ...extra });
  const used = new Set();
  const groups = cj.groups.map((g) => ({
    id: g.id, title: g.title,
    items: g.items.filter((i) => config.commands[i.script] && scripts[i.script]).map((i) => { used.add(i.script); return info(i.script, { example: i.example }); }),
  })).filter((g) => g.items.length);
  const rest = Object.keys(config.commands).filter((s) => scripts[s] && !used.has(s)).map((s) => info(s));
  if (rest.length) groups.push({ id: 'other', title: 'سایر', items: rest });
  // دستورهای تازه‌ای که در commands.json هستند ولی هنوز برچسب فارسی ندارند، در حالت پیشرفته با خطر «تغییر فایل» دیده می‌شوند
  const hidden = new Set(config.hiddenScripts ?? []);
  const unknown = cj.groups.flatMap((g) => g.items).filter((i) => scripts[i.script] && !config.commands[i.script] && !hidden.has(i.script));
  if (unknown.length) groups.push({ id: 'new', title: 'دستورهای تازه (هنوز برچسب فارسی ندارند)', items: unknown.map((i) => ({ script: i.script, label: i.script, risk: 'file', advanced: true, what: i.what ?? '', example: i.example, unlabeled: true })) });
  return groups;
}

function resolveBin(script) {
  const cmd = (pkg().scripts ?? {})[script];
  if (!cmd) throw httpError(404, 'چنین دستوری در پروژه نیست');
  if (/[&|;<>`$]/.test(cmd)) throw httpError(400, 'این دستور ترکیبی است و از داشبورد اجرا نمی‌شود');
  const t = cmd.trim().split(/\s+/);
  if (t[0] === 'node') return { bin: process.execPath, args: t.slice(1) };
  if (t[0] === 'astro') return { bin: process.execPath, args: [path.join(ROOT, 'node_modules', 'astro', 'astro.js'), ...t.slice(1)] };
  if (t[0] === 'python3' || t[0] === 'python') return { bin: process.platform === 'win32' ? 'python' : 'python3', args: t.slice(1) };
  throw httpError(400, 'نوع این دستور پشتیبانی نمی‌شود');
}

function buildArgs(script, cmd, p) {
  const a = [...(cmd.args ?? [])];
  const code = String(p.code ?? '').trim().toUpperCase();
  if (cmd.needsCode) {
    if (!CODE_RE.test(code)) throw httpError(400, 'کد راهنما را انتخاب کنید (مثل TAX-011)');
    if (script === 'frames') {
      const f = path.basename(String(p.video ?? ''));
      const abs = path.join(VIDEO_DIR, f);
      if (!f || !fs.existsSync(abs)) throw httpError(400, 'فایل فیلم را انتخاب کنید');
      const num = (v, d, lo, hi) => { const n = Number(v ?? d); if (!Number.isFinite(n) || n < lo || n > hi) throw httpError(400, 'مقدار عددی خارج از بازه است'); return n; };
      a.push(abs, code, '--sens', String(num(p.sens, 0.08, 0.01, 0.9)), '--max', String(num(p.max, 30, 1, 60)));
      if (Number(p.every) > 0) a.push('--every', String(num(p.every, 0, 1, 60)));
    } else a.push(code);
  }
  if (script === 'shoot') {
    if (p.all) a.push('--all'); else if (CODE_RE.test(code)) a.push(code); else throw httpError(400, 'یک راهنما را انتخاب کنید یا «همه» را بزنید');
    if (p.mobile) a.push('--mobile');
  }
  if (p.extra) {
    if (!cmd.advanced) throw httpError(400, 'گزینه‌ی اضافی برای این دستور مجاز نیست');
    for (const tok of String(p.extra).trim().split(/\s+/).filter(Boolean)) {
      if (!/^[\w\u0600-\u06FF@./:=+,-]+$/.test(tok) && !/^--?[\w-]+$/.test(tok)) throw httpError(400, `گزینه‌ی «${tok}» مجاز نیست`);
      a.push(tok);
    }
  }
  return a;
}

export function start({ script, params = {}, actor, confirm }) {
  const cmd = config.commands[script];
  if (!cmd) throw httpError(404, 'این دستور در فهرست مجاز نیست');
  const risk = cmd.risk ?? 'safe';
  if (risk === 'external' && !confirm) throw httpError(409, 'این کار اثر بیرونی یا هزینه دارد و باید صریحاً تأیید شود');
  const running = [...jobs.values()].find((j) => j.status === 'running' && j.risk !== 'service' && risk !== 'service');
  if (running) throw httpError(409, `یک کار دیگر در حال اجراست: «${running.label}». صبر کنید تمام شود.`);
  if (risk === 'service' && [...jobs.values()].some((j) => j.script === script && j.status === 'running')) throw httpError(409, 'این بخش هم‌اکنون روشن است');

  const { bin, args: baseArgs } = resolveBin(script);
  const extra = buildArgs(script, cmd, params);
  // اگر «باز شدن با موبایل» روشن است، پیش‌نمایش سایت هم روی شبکه‌ی محلی شنیده شود
  const lan = (script === 'dev' || script === 'preview') && getSettings().mobileAccess;
  if (lan) extra.push('--host', '0.0.0.0');
  const id = rid(4);
  const job = { id, script, label: cmd.label, risk, status: 'running', startedAt: nowIso(), endedAt: null, exit: null, out: [], size: 0, listeners: new Set(), lan, snapshotId: null, changed: [], summary: '', url: null, actor, params: { ...params, extra: params.extra } };
  if (risk === 'file') { job.snapshotId = snaps.create({ label: `پیش از «${cmd.label}»`, dirs: config.snapshotDirs, actor }).id; }
  const env = { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1', ...(cmd.needsBrowser ? browserEnv() : {}) };
  const child = spawn(bin, [...baseArgs, ...extra], { cwd: ROOT, env, detached: risk === 'service' && process.platform !== 'win32', windowsHide: true });
  job.child = child;
  const push = (txt) => {
    const t = stripAnsi(String(txt));
    job.size += t.length; if (job.size < 400000) job.out.push(t);
    for (const r of job.listeners) r.write(`data: ${JSON.stringify({ t: 'out', text: t })}\n\n`);
    if (risk === 'service' && !job.url) { const m = /(https?:\/\/(?:localhost|127\.0\.0\.1):\d+\S*)/.exec(t); if (m) { job.url = m[1].replace(/[\s)]+$/, ''); } }
  };
  child.stdout.on('data', push); child.stderr.on('data', push);
  child.on('error', (e) => push(`\nخطا در اجرا: ${e.message}\n`));
  child.on('close', (code, sig) => {
    job.exit = code; job.endedAt = nowIso();
    if (job.status === 'running') job.status = code === 0 ? 'done' : (sig || job.stopped ? 'stopped' : 'failed');
    const lines = job.out.join('').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    job.summary = lines.slice(-4).join(' · ').slice(0, 500);
    if (job.snapshotId) {
      try { job.changed = snaps.changedSince(job.snapshotId); if (job.changed.length) addTouched(job.changed, actor); } catch { /* ignore */ }
    }
    logEvent({ actor, action: 'command', itemType: null, itemCode: params.code ?? null, params: { script, args: extra }, result: job.status, exit: code, durationMs: Date.parse(job.endedAt) - Date.parse(job.startedAt), snapshotId: job.snapshotId, summary: `${cmd.label}: ${job.changed.length} فایل تغییر کرد` });
    for (const r of job.listeners) { r.write(`data: ${JSON.stringify({ t: 'end', ...pub(job) })}\n\n`); r.end(); }
    job.listeners.clear();
  });
  jobs.set(id, job);
  if (jobs.size > 40) jobs.delete(jobs.keys().next().value);
  return pub(job);
}

const lanUrls = (j) => {
  if (!j.url || !j.lan) return [];
  const u = new URL(j.url);
  return Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => `http://${i.address}:${u.port}${u.pathname}`);
};
const pub = (j) => ({ lanUrls: lanUrls(j),  id: j.id, script: j.script, label: j.label, risk: j.risk, status: j.status, startedAt: j.startedAt, endedAt: j.endedAt, exit: j.exit, snapshotId: j.snapshotId, changed: j.changed, summary: j.summary, url: j.url });
export const getJob = (id) => { const j = jobs.get(id); return j ? { ...pub(j), output: j.out.join('') } : null; };
export const listJobs = () => [...jobs.values()].reverse().map(pub);
export const runningServices = () => [...jobs.values()].filter((j) => j.risk === 'service' && j.status === 'running').map(pub);

export function subscribe(id, res) {
  const j = jobs.get(id);
  if (!j) return false;
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive' });
  res.write(`data: ${JSON.stringify({ t: 'out', text: j.out.join('') })}\n\n`);
  if (j.status !== 'running') { res.write(`data: ${JSON.stringify({ t: 'end', ...pub(j) })}\n\n`); res.end(); return true; }
  j.listeners.add(res); res.on('close', () => j.listeners.delete(res));
  return true;
}

function killTree(j) {
  const pid = j.child?.pid; if (!pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true });
  else { try { process.kill(j.risk === 'service' ? -pid : pid, 'SIGTERM'); } catch { try { process.kill(pid, 'SIGTERM'); } catch { /* ignore */ } } }
}
export function stop(id) {
  const j = jobs.get(id);
  if (!j || j.status !== 'running') throw httpError(404, 'کار در حال اجرا پیدا نشد');
  j.stopped = true; j.status = j.risk === 'service' ? 'stopped' : 'cancelled'; killTree(j);
  return pub(j);
}
export function stopAll() { for (const j of jobs.values()) if (j.status === 'running') { j.stopped = true; killTree(j); } }
