// ارسال و دریافت تغییرات با توکن گیت‌هاب (بدون نیاز به نصب git).
// روش: مقایسه‌ی فایل‌های محلی با درخت مخزن (SHA بلاب)، ساخت commit با Git Data API، و شاخه + Pull Request.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, config, getSettings, getSecrets } from './store.mjs';
import { httpError, toPosix, walk, inside, writeAtomic } from './util.mjs';
import * as snaps from './snapshots.mjs';
import { listTouched, clearTouched, addTouched } from './touched.mjs';

const API = process.env.CAFI_GITHUB_API || 'https://api.github.com';
const TEXT_EXT = new Set(['.md', '.json', '.mjs', '.js', '.ts', '.astro', '.css', '.html', '.yml', '.yaml', '.txt', '.svg', '.py', '.csv']);
const MAX_FILE = 20 * 1024 * 1024;

export function blobSha(buf) {
  return crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${buf.length}\0`), buf])).digest('hex');
}
// فایل متنی با پایان خط ویندوزی (CRLF) را به LF تبدیل می‌کنیم تا با مخزن یکی شود
function localBytes(abs) {
  let buf = fs.readFileSync(abs);
  if (TEXT_EXT.has(path.extname(abs).toLowerCase()) && buf.includes(13)) buf = Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
  return buf;
}

async function gh(token, method, url, body) {
  const res = await fetch(API + url, {
    method, signal: AbortSignal.timeout(60000),
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'cafinetyar-dashboard', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch((e) => { throw httpError(502, `اتصال به گیت‌هاب ممکن نشد (${e.cause?.code ?? e.message}). اینترنت یا فیلترشکن را بررسی کنید.`); });
  const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* ignore */ }
  if (!res.ok) {
    const m = json?.message ?? text.slice(0, 200);
    if (res.status === 401) throw httpError(401, 'توکن گیت‌هاب درست نیست یا منقضی شده است');
    if (res.status === 403) throw httpError(403, `دسترسی توکن کافی نیست یا محدودیت گیت‌هاب فعال شده (${m}). توکن باید Contents و Pull requests را «Read and write» داشته باشد.`);
    if (res.status === 404) throw httpError(404, 'مخزن پیدا نشد یا توکن به آن دسترسی ندارد. نام مخزن و دسترسی توکن را بررسی کنید.');
    if (res.status === 409 || res.status === 422) throw httpError(res.status, `گیت‌هاب پذیرفت نکرد: ${m}`);
    throw httpError(502, `خطای گیت‌هاب (${res.status}): ${m}`);
  }
  return json;
}

function creds() {
  const s = getSettings(); const { githubToken } = getSecrets();
  if (!githubToken) throw httpError(400, 'اول توکن گیت‌هاب را در «تنظیمات ← ارسال به گیت‌هاب» وارد کنید');
  if (!s.github.repo) throw httpError(400, 'نام مخزن را در تنظیمات وارد کنید (مثل pourimoto/cafinetyar-docs)');
  return { token: githubToken, repo: s.github.repo, branch: s.github.branch, mode: s.github.mode };
}

export async function checkToken() {
  const { token, repo, branch } = creds();
  const me = await gh(token, 'GET', '/user');
  const r = await gh(token, 'GET', `/repos/${repo}`);
  await gh(token, 'GET', `/repos/${repo}/branches/${encodeURIComponent(branch)}`).catch((e) => { throw httpError(e.status ?? 404, `شاخه‌ی «${branch}» پیدا نشد`); });
  return { login: me.login, repo: r.full_name, private: r.private, canPush: !!r.permissions?.push, canAdmin: !!r.permissions?.admin, defaultBranch: r.default_branch };
}

const allowed = () => config.send.allowedPaths;
const excluded = () => new Set(config.send.exclude);
const underAllowed = (p) => allowed().some((a) => p === a || p.startsWith(a + '/'));

function localFiles() {
  const out = new Map();
  for (const a of allowed()) {
    const abs = path.join(ROOT, a);
    if (!fs.existsSync(abs)) continue;
    const files = fs.statSync(abs).isFile() ? [abs] : walk(abs, { skip: [...excluded()] });
    for (const f of files) {
      const rel = toPosix(path.relative(ROOT, f));
      if (rel.split('/').some((x) => excluded().has(x)) || rel.endsWith('.tmp')) continue;
      if (fs.statSync(f).size > MAX_FILE) continue;
      out.set(rel, f);
    }
  }
  return out;
}

async function remoteTree(token, repo, branch) {
  const t = await gh(token, 'GET', `/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  const map = new Map();
  for (const e of t.tree ?? []) if (e.type === 'blob' && underAllowed(e.path)) map.set(e.path, e.sha);
  return { map, truncated: !!t.truncated, sha: t.sha };
}

export async function status() {
  const { token, repo, branch } = creds();
  const info = await checkToken();
  const remote = await remoteTree(token, repo, branch);
  const touched = listTouched();
  const local = localFiles();
  const mine = [], other = [], remoteNewer = [];
  for (const [rel, abs] of local) {
    const sha = blobSha(localBytes(abs)); const r = remote.map.get(rel);
    if (r === sha) { continue; }
    const row = { path: rel, state: r ? 'modified' : 'added', touched: !!touched[rel], size: fs.statSync(abs).size };
    (touched[rel] ? mine : other).push(row);
  }
  for (const rel of Object.keys(touched)) if (!local.has(rel) && remote.map.has(rel)) mine.push({ path: rel, state: 'deleted', touched: true, size: 0 });
  // فایل‌هایی که در مخزن تازه‌ترند یا فقط آنجا هستند (برای «دریافت آخرین نسخه»)
  for (const [rel, sha] of remote.map) { const abs = local.get(rel); if (!abs) { if (!touched[rel]) remoteNewer.push({ path: rel, state: 'remote-only' }); } }
  return { ...info, branch, mode: getSettings().github.mode, truncated: remote.truncated, mine, other: other.slice(0, 300), otherCount: other.length, remoteOnly: remoteNewer.slice(0, 300), remoteOnlyCount: remoteNewer.length };
}

const pad = (n) => String(n).padStart(2, '0');
export async function send({ paths, message, mode, actorLabel }) {
  const { token, repo, branch } = creds();
  const st = await status();
  if (!st.canPush) throw httpError(403, `حساب «${st.login}» اجازه‌ی نوشتن در ${repo} ندارد. از مالک مخزن بخواهید شما را Collaborator کند (راهنما: docs/GITHUB-SEND-GUIDE.md).`);
  const rows = new Map([...st.mine, ...st.other].map((r) => [r.path, r]));
  const chosen = (paths ?? []).map((p) => { const r = rows.get(p); if (!r) throw httpError(400, `«${p}» جزو تغییرهای قابل‌ارسال نیست`); return r; });
  if (!chosen.length) throw httpError(400, 'هیچ فایلی انتخاب نشده است');
  const msg = String(message || '').trim().slice(0, 200) || 'به‌روزرسانی از داشبورد';
  const useMode = mode === 'direct' ? 'direct' : 'pr';
  if (useMode === 'direct' && !st.canAdmin && st.private === undefined) { /* ادامه */ }

  const ref = await gh(token, 'GET', `/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`);
  const baseSha = ref.object.sha;
  const baseCommit = await gh(token, 'GET', `/repos/${repo}/git/commits/${baseSha}`);
  const entries = [];
  const queue = chosen.filter((r) => r.state !== 'deleted');
  let idx = 0;
  const worker = async () => {
    while (idx < queue.length) {
      const r = queue[idx++]; const abs = inside(ROOT, r.path);
      const blob = await gh(token, 'POST', `/repos/${repo}/git/blobs`, { content: localBytes(abs).toString('base64'), encoding: 'base64' });
      entries.push({ path: r.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  for (const r of chosen.filter((x) => x.state === 'deleted')) entries.push({ path: r.path, mode: '100644', type: 'blob', sha: null });
  const tree = await gh(token, 'POST', `/repos/${repo}/git/trees`, { base_tree: baseCommit.tree.sha, tree: entries });
  const commit = await gh(token, 'POST', `/repos/${repo}/git/commits`, { message: `${msg}\n\nارسال‌شده از داشبورد کافی‌نت‌یار (${actorLabel ?? 'کاربر'})`, tree: tree.sha, parents: [baseSha] });

  let result;
  if (useMode === 'direct') {
    await gh(token, 'PATCH', `/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, { sha: commit.sha, force: false });
    result = { mode: 'direct', branch, commit: commit.sha, url: `https://github.com/${repo}/commit/${commit.sha}` };
  } else {
    const d = new Date();
    const name = `dashboard/${st.login}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    await gh(token, 'POST', `/repos/${repo}/git/refs`, { ref: `refs/heads/${name}`, sha: commit.sha });
    const pr = await gh(token, 'POST', `/repos/${repo}/pulls`, { title: msg, head: name, base: branch, body: `تغییرهای ارسال‌شده از داشبورد کافی‌نت‌یار\n\nفایل‌ها (${chosen.length}):\n${chosen.map((r) => `- \`${r.path}\` (${r.state})`).join('\n')}` });
    result = { mode: 'pr', branch: name, commit: commit.sha, url: pr.html_url, number: pr.number };
  }
  clearTouched(chosen.map((r) => r.path));
  return { ...result, files: chosen.length };
}

// دریافت آخرین نسخه‌ی فایل‌هایی که خودمان دست نزده‌ایم (برای همکارانی که نسخه‌ی قدیمی دارند)
export async function pullPreview() {
  const { token, repo, branch } = creds();
  const remote = await remoteTree(token, repo, branch);
  const touched = listTouched(); const local = localFiles(); const rows = [];
  for (const [rel, sha] of remote.map) {
    if (touched[rel]) { const abs = local.get(rel); if (abs && blobSha(localBytes(abs)) !== sha) rows.push({ path: rel, state: 'conflict', note: 'هم شما و هم مخزن تغییرش داده‌اید؛ دریافت نمی‌شود' }); continue; }
    const abs = local.get(rel);
    if (!abs) rows.push({ path: rel, state: 'new', sha });
    else if (blobSha(localBytes(abs)) !== sha) rows.push({ path: rel, state: 'newer', sha });
  }
  return { rows: rows.slice(0, 500), count: rows.length };
}
export async function pull(paths, actor) {
  const { token, repo, branch } = creds();
  const remote = await remoteTree(token, repo, branch);
  const touched = listTouched();
  const todo = (paths ?? []).filter((p) => remote.map.has(p) && !touched[p]);
  if (!todo.length) throw httpError(400, 'چیزی برای دریافت انتخاب نشده است');
  const snap = snaps.create({ label: `پیش از دریافت ${todo.length} فایل از گیت‌هاب`, files: todo, actor });
  for (const rel of todo) {
    const blob = await gh(token, 'GET', `/repos/${repo}/git/blobs/${remote.map.get(rel)}`);
    writeAtomic(inside(ROOT, rel), Buffer.from(blob.content, 'base64'));
  }
  return { snapshot: snap, count: todo.length };
}
