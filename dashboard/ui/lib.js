import { withIcons } from './icons.js';
// ابزارهای مشترک رابط: ساخت عنصر، درخواست، toast، پنجره
export const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'open') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) { if (kid == null || kid === false) continue; el.append(...(kid.nodeType ? [kid] : tag === 'option' ? [String(kid).replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '')] : withIcons(String(kid)))); }
  return el;
};
export const $ = (sel, root = document) => root.querySelector(sel);
export const clear = (el) => { el.replaceChildren(); return el; };

export class ApiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }
let onUnauth = () => {};
export const setOnUnauth = (f) => (onUnauth = f);

export async function api(method, url, body, { headers = {}, raw } = {}) {
  const init = { method, headers: { 'x-requested-with': 'dashboard', ...headers } };
  if (raw !== undefined) { init.body = raw; init.headers['content-type'] = 'application/octet-stream'; }
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers['content-type'] = 'application/json'; }
  let res;
  try { res = await fetch(url, init); } catch { throw new ApiError('ارتباط با داشبورد قطع شد. آیا کامپیوتر روشن است و برنامه باز است؟', 0); }
  let data = null; try { data = await res.json(); } catch { /* بدنه خالی */ }
  if (res.status === 401 && data?.login) onUnauth();
  if (!res.ok) throw new ApiError(data?.error ?? `خطا (${res.status})`, res.status);
  return data;
}

// ---------- toast ----------
const toasts = () => document.getElementById('toasts');
export function toast(text, { kind = '', seconds = 4, action } = {}) {
  const el = h('div', { class: `toast ${kind}`, role: 'status' }, h('span', { class: 'grow' }, text));
  let timer;
  const close = () => { clearTimeout(timer); el.remove(); };
  if (action) el.append(h('button', { onClick: async () => { close(); await action.run(); } }, action.label));
  if (seconds) { el.append(h('i', { class: 'bar', style: `animation-duration:${seconds}s` })); timer = setTimeout(close, seconds * 1000); }
  else el.append(h('button', { onClick: close, 'aria-label': 'بستن' }, '✕'));
  if (action?.label === 'بازگردانی') el.dataset.undo = '1';
  toasts().append(el);
  return { close };
}
// Ctrl+Z وقتی دکمه‌ی «بازگردانی» روی صفحه است همان را می‌زند
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.code !== 'KeyZ' || e.shiftKey || e.defaultPrevented || e.target.closest?.('textarea,input') || document.querySelector('.stage canvas')) return;
  const b = [...document.querySelectorAll('.toast[data-undo] button')].at(-1);
  if (b) { e.preventDefault(); b.click(); }
});
export const errToast = (e) => toast(e?.message ?? String(e), { kind: 'err', seconds: 8 });

// toast با شمارش‌معکوس «لغو» پیش از اجرای کارِ غیرقابل‌بازگشت
export function countdown(label, seconds, run) {
  return new Promise((resolve) => {
    let done = false;
    const t = toast(label, { seconds, action: { label: 'لغو', run: async () => { done = true; resolve(false); } } });
    setTimeout(async () => { if (done) return; done = true; t.close(); try { await run(); } finally { resolve(true); } }, seconds * 1000);
  });
}

// ---------- پنجره ----------
export function modal(title, bodyBuilder) {
  const bg = h('div', { class: 'modal-bg', role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  const close = () => { bg.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc);
  const box = h('div', { class: 'modal' }, h('div', { class: 'row' }, h('h2', { class: 'grow', style: 'margin:0' }, title), h('button', { class: 'btn ghost icon-btn', onClick: close, 'aria-label': 'بستن' }, '✕')));
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  bg.append(box); document.body.append(bg);
  bodyBuilder(box, close);
  return close;
}
export const confirmBox = (title, text, okLabel = 'تأیید', danger = false) => new Promise((resolve) => {
  modal(title, (box, close) => {
    box.append(h('p', {}, text), h('div', { class: 'row', style: 'margin-top:1rem' },
      h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onClick: () => { close(); resolve(true); } }, okLabel),
      h('button', { class: 'btn', onClick: () => { close(); resolve(false); } }, 'انصراف')));
  });
});

// ---------- نمایش ----------
export const Q = { draft: ['🔴', 'پیش‌نویس', 'bad'], 'verified-text': ['🟡', 'تأییدشده (متن)', 'warn'], 'verified-visual': ['🟢', 'تأییدشده (تصویری)', 'ok'] };
export const qBadge = (q) => { const [i, t, k] = Q[q] ?? Q.draft; return h('span', { class: `badge ${k}` }, `${i} ${t}`); };
export const toneBadge = (t) => t === 'done' ? h('span', { class: 'badge ok' }, '✅ لحن کامل') : t === 'pending' ? h('span', { class: 'badge warn' }, '⏳ اول بازنویسی') : h('span', { class: 'badge gray' }, '—');
export const fa = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
export const when = (iso) => { try { return new Date(iso).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' }); } catch { return iso; } };
export const fmtSize = (b) => b > 1048576 ? `${fa((b / 1048576).toFixed(1))} مگابایت` : `${fa(Math.max(1, Math.round(b / 1024)))} کیلوبایت`;
export const copy = async (text) => { try { await navigator.clipboard.writeText(text); toast('کپی شد ✓', { kind: 'okk', seconds: 2 }); } catch { const t = h('textarea', {}, text); document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); toast('کپی شد ✓', { kind: 'okk', seconds: 2 }); } };
export const debounce = (f, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
export const normFa = (s) => String(s ?? '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/\u200c/g, ' ').toLowerCase();

// آدرس پیش‌نمایش: اگر داشبورد با IP باز شده، پیش‌نمایش هم با همان IP باز می‌شود
export function siteUrl(u) {
  if (!u || ['localhost', '127.0.0.1'].includes(location.hostname)) return u;
  const x = new URL(u); x.hostname = location.hostname; return x.href;
}
