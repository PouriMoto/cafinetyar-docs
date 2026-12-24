// ضبط تصویر از صفحه‌نمایش (فیلم در حال پخش یا انجام واقعی کار) → عکس مرحله‌ها
import { h, clear, api, toast, errToast, modal, confirmBox, fa } from './lib.js';
import { undo, loadItems } from './app.js';
import { annotator } from './annotate.js';

const S = { code: null, stream: null, video: null, canvas: document.createElement('canvas'), region: null, caps: [], known: [], auto: false, sens: 0.05, timer: null, last: null, prev: null, stable: 0, lastAt: 0, busy: false, panel: null, ui: null, startN: 1, dup: 6 };
const SENS = { high: 0.03, normal: 0.05, low: 0.09 };
const dist = (a, b) => { if (!a || !b) return 64; let x = BigInt('0x' + a) ^ BigInt('0x' + b), n = 0; while (x) { n += Number(x & 1n); x >>= 1n; } return n; };
const supported = () => !!navigator.mediaDevices?.getDisplayMedia && window.isSecureContext;
const live = () => !!S.stream && S.stream.getVideoTracks().some((t) => t.readyState === 'live');
const regionKey = (c) => `cd_region_${c}`;
const loadRegion = (c) => { try { return JSON.parse(localStorage.getItem(regionKey(c)) ?? localStorage.getItem('cd_region_last') ?? 'null'); } catch { return null; } };

// ---------- گرفتن کادر ----------
function grab() {
  const v = S.video, vw = v.videoWidth, vh = v.videoHeight;
  const r = S.region ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = Math.round(r.x * vw), sy = Math.round(r.y * vh), sw = Math.max(8, Math.round(r.w * vw)), sh = Math.max(8, Math.round(r.h * vh));
  S.canvas.width = sw; S.canvas.height = sh;
  S.canvas.getContext('2d').drawImage(v, sx, sy, sw, sh, 0, 0, sw, sh);
  return S.canvas;
}
const thumb = () => {
  const c = document.createElement('canvas'); c.width = 32; c.height = 18;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(S.canvas, 0, 0, 32, 18);
  const d = x.getImageData(0, 0, 32, 18).data, o = new Float32Array(576);
  for (let i = 0; i < 576; i++) o[i] = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255;
  return o;
};
const mad = (a, b) => { if (!a || !b) return 1; let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

export async function capture(reason = 'manual') {
  if (!live() || S.busy) return;
  if (S.caps.length >= 80) return toast('حداکثر ۸۰ عکس در هر نوبت', { seconds: 4 });
  S.busy = true;
  try {
    grab(); const small = thumb();
    const blob = await new Promise((r) => S.canvas.toBlob(r, 'image/webp', 0.92));
    const r = await api('POST', `/api/item/guides/${S.code}/capture`, undefined, { raw: blob });
    const hit = S.known.map((k) => ({ k, d: dist(k.hash, r.hash) })).filter((x) => x.d <= S.dup).sort((a, b) => a.d - b.d)[0];
    const cap = { ...r, n: Math.max(0, ...S.caps.map((x) => x.n)) + 1, reason, dup: hit?.k.label ?? null };
    S.caps.push(cap); S.known.push({ hash: r.hash, label: `عکس ${fa(cap.n)}` });
    S.lastThumb = small; S.lastAt = Date.now();
    paint(); if (cap.dup) beep();
  } catch (e) { errToast(e); } finally { S.busy = false; }
}
const beep = () => { try { const a = new AudioContext(), o = a.createOscillator(); o.frequency.value = 520; o.connect(a.destination); o.start(); setTimeout(() => { o.stop(); a.close(); }, 120); } catch { /* ignore */ } };
async function removeCap(c) {
  try {
    await api('DELETE', `/api/draft?rel=${encodeURIComponent(c.rel)}`);
    S.caps = S.caps.filter((x) => x !== c); S.known = S.known.filter((k) => k.hash !== c.hash);
  } catch (e) { errToast(e); }
  paint();
}
const xButton = (f) => h('button', { type: 'button', class: 'x-btn', title: 'حذف این عکس', 'aria-label': 'حذف این عکس', onClick: (e) => { e.stopPropagation(); f(); } }, '✕');
// متن مرحله و نکته/هشدار، همان لحظه‌ی عکس گرفتن
const noteFields = (c) => h('div', { class: 'col', style: 'gap:.25rem' },
  h('textarea', { rows: 2, placeholder: 'توضیح مرحله (خالی = متن فعلی بماند)', value: c.text ?? '', onInput: (e) => { c.text = e.target.value; } }),
  h('select', { 'aria-label': 'نوع نکته', onChange: (e) => { c.hintType = e.target.value; } }, h('option', { value: 'tip', selected: c.hintType !== 'danger' }, '💡 نکته'), h('option', { value: 'danger', selected: c.hintType === 'danger' }, '⚠️ هشدار')),
  h('input', { type: 'text', placeholder: 'متن نکته یا هشدار (اختیاری)', value: c.hint ?? '', onInput: (e) => { c.hint = e.target.value; } }));
async function undoLast() {
  const c = S.caps.pop(); if (!c) return;
  try { await api('DELETE', `/api/draft?rel=${encodeURIComponent(c.rel)}`); S.known = S.known.filter((k) => k.hash !== c.hash || k.label !== `عکس ${fa(c.n)}`); } catch (e) { errToast(e); }
  paint();
}

// ---------- ضبط خودکار با تغییر صفحه ----------
function tick() {
  if (!live() || !S.auto || S.busy) return;
  try {
    grab(); const cur = thumb();
    const dPrev = mad(cur, S.prev), dCap = S.lastThumb ? mad(cur, S.lastThumb) : 1;
    S.prev = cur; S.stable = dPrev < 0.012 ? S.stable + 1 : 0;
    if (S.stable >= 2 && dCap > S.sens && Date.now() - S.lastAt > 1200) { S.stable = 0; capture('auto'); }
  } catch { /* ویدیو هنوز آماده نیست */ }
}
function setAuto(on) { S.auto = on; clearInterval(S.timer); if (on) S.timer = setInterval(tick, 500); paint(); }

// ---------- شروع / پایان ----------
async function connect() {
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 8 }, audio: false });
    S.stream = stream; S.video = document.createElement('video'); S.video.srcObject = stream; S.video.muted = true; await S.video.play();
    stream.getVideoTracks()[0].addEventListener('ended', () => { toast('اشتراک صفحه‌نمایش تمام شد', { seconds: 4 }); stop(false); });
    await new Promise((r) => (S.video.videoWidth ? r() : S.video.addEventListener('loadeddata', r, { once: true })));
    if (!S.region) S.region = loadRegion(S.code);
    paint();
  } catch (e) { toast(e.name === 'NotAllowedError' ? 'اجازه‌ی اشتراک صفحه‌نمایش داده نشد' : `ضبط ممکن نشد: ${e.message}`, { kind: 'err', seconds: 6 }); }
}
export function stop(goReview = true) {
  clearInterval(S.timer); S.auto = false;
  S.stream?.getTracks().forEach((t) => t.stop()); S.stream = null; S.video = null;
  try { S.panel?.close(); } catch { /* ignore */ } S.panel = null;
  if (goReview && S.caps.length) location.hash = `#/capture/${S.code}/review?start=${S.startN}`; else paint();
}

// ---------- انتخاب ناحیه ----------
function pickRegion() {
  if (!live()) return toast('اول صفحه‌نمایش را انتخاب کنید', { seconds: 3 });
  const keep = S.region; S.region = null; grab(); S.region = keep;
  const url = S.canvas.toDataURL('image/png');
  modal('ناحیه‌ی ضبط را بکشید', (box, close) => {
    const img = h('img', { src: url, alt: 'نمای فعلی صفحه‌نمایش', style: 'max-width:100%;display:block;border-radius:8px' }), cv = h('canvas');
    const stage = h('div', { class: 'stage' }, img, cv); let r = null, drag = null;
    const draw = (x) => { const w = img.clientWidth, hh = img.clientHeight; cv.width = w; cv.height = hh; const c = cv.getContext('2d'); c.clearRect(0, 0, w, hh); if (x) { c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(0, 0, w, hh); c.clearRect(x.x * w, x.y * hh, x.w * w, x.h * hh); c.lineWidth = 3; c.strokeStyle = '#fbbf24'; c.strokeRect(x.x * w, x.y * hh, x.w * w, x.h * hh); } };
    const pt = (e) => { const b = cv.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) }; };
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); drag = pt(e); });
    cv.addEventListener('pointermove', (e) => { if (!drag) return; const p = pt(e); draw({ x: Math.min(drag.x, p.x), y: Math.min(drag.y, p.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y) }); });
    cv.addEventListener('pointerup', (e) => { const p = pt(e); r = { x: Math.min(drag.x, p.x), y: Math.min(drag.y, p.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y) }; drag = null; draw(r); });
    img.addEventListener('load', () => draw(keep));
    box.append(h('p', { class: 'muted small' }, 'فقط همین بخش از صفحه ضبط می‌شود (مثلاً پنجره‌ی مرورگر بدون نوار ابزار). ناحیه برای دفعه‌های بعد هم یادآوری می‌شود.'), stage,
      h('div', { class: 'row', style: 'margin-top:.8rem' }, h('button', { class: 'btn primary', onClick: () => { if (!r || r.w < 0.03 || r.h < 0.03) return toast('یک ناحیه‌ی بزرگ‌تر بکشید', { seconds: 3 }); S.region = r; const j = JSON.stringify(r); localStorage.setItem(regionKey(S.code), j); localStorage.setItem('cd_region_last', j); close(); paint(); } }, 'ذخیره‌ی ناحیه'),
        h('button', { class: 'btn', onClick: () => { S.region = null; localStorage.removeItem(regionKey(S.code)); localStorage.removeItem('cd_region_last'); close(); paint(); } }, 'کل تصویر')));
  });
}

// ---------- پنل شناور ----------
async function floatingPanel() {
  let w = null;
  if ('documentPictureInPicture' in window) { try { w = await window.documentPictureInPicture.requestWindow({ width: 310, height: 380 }); } catch { /* ادامه */ } }
  if (!w) { w = window.open('', 'cd_capture_panel', 'popup,width=330,height=420'); if (!w) return toast('مرورگر پنجره‌ی شناور را مسدود کرد؛ از پنل داخل همین صفحه استفاده کنید', { seconds: 6 }); }
  w.document.documentElement.lang = 'fa'; w.document.documentElement.dir = 'rtl'; w.document.documentElement.dataset.theme = document.documentElement.dataset.theme ?? '';
  w.document.head.append(h('link', { rel: 'stylesheet', href: `${location.origin}/style.css` }), h('title', {}, 'ضبط تصویر'));
  w.document.body.style.cssText = 'margin:0;padding:.7rem;background:var(--bg)';
  S.panel = { win: w, close: () => w.close() }; w.addEventListener('pagehide', () => { S.panel = null; });
  w.addEventListener('keydown', (e) => { if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); capture(); } });
  paint();
}

// ---------- نمایش ----------
const panelBody = () => h('div', { class: 'col' },
  h('div', { class: 'row' }, h('b', { class: 'grow' }, `ضبط: ${S.code}`), h('span', { class: 'badge' }, `${fa(S.caps.length)} عکس`)),
  h('button', { class: 'btn good', style: 'min-height:64px;font-size:1.2rem', disabled: !live(), onClick: () => capture() }, '📸 عکس بگیر'),
  S.caps.at(-1) ? h('div', { class: 'col shot' }, xButton(() => removeCap(S.caps.at(-1))), h('img', { src: S.caps.at(-1).preview, alt: 'آخرین عکس', style: 'width:100%;border-radius:8px;border:2px solid var(--line)' }), S.caps.at(-1).dup ? h('div', { class: 'banner', style: 'margin:0' }, `⚠️ شبیه ${S.caps.at(-1).dup} است`) : null) : h('div', { class: 'muted small' }, 'هنوز عکسی گرفته نشده'),
  h('div', { class: 'row' }, h('input', { type: 'checkbox', id: 'au', checked: S.auto, onChange: (e) => setAuto(e.target.checked) }), h('label', { for: 'au', style: 'margin:0' }, 'خودکار با تغییر صفحه')),
  h('div', { class: 'row' }, h('button', { class: 'btn sm', disabled: !S.caps.length, onClick: undoLast }, '↩︎ حذف آخرین'), h('button', { class: 'btn sm primary', onClick: () => stop(true) }, '⏹ پایان و انتخاب مرحله‌ها')),
  h('p', { class: 'hint', style: 'margin:0' }, 'Space یا Enter هم عکس می‌گیرد.'));

function paint() {
  if (S.panel?.win && !S.panel.win.closed) { const b = S.panel.win.document.body; b.replaceChildren(panelBody()); }
  if (S.ui) S.ui();
}

// ---------- صفحه‌ی ضبط ----------
export async function captureView({ view, parts, onLeave }) {
  const code = parts[1];
  if (parts[2] === 'review') return reviewView({ view, parts, onLeave });
  const d = await api('GET', `/api/item/guides/${encodeURIComponent(code)}`);
  const hs = await api('GET', `/api/item/guides/${encodeURIComponent(code)}/hashes`);
  if (S.code !== code) { S.caps = []; S.known = []; S.region = loadRegion(code); stop(false); S.code = code; }
  S.dup = hs.dupDistance;
  S.known = [...S.known.filter((k) => k.label.startsWith('عکس')), ...Object.entries(hs.steps).map(([n, hash]) => ({ hash, label: `مرحله‌ی ${fa(n)}` }))];
  const first = d.steps.find((s) => !s.image && !s.imageUrl)?.n ?? 1; S.startN = S.startN && S.code === code && S.caps.length ? S.startN : first;
  const body = h('div');
  const startSel = h('select', { onChange: (e) => (S.startN = Number(e.target.value)) }, d.steps.map((s) => h('option', { value: s.n, selected: s.n === S.startN }, `مرحله ${fa(s.n)}${s.image ? ' (عکس دارد)' : ''} — ${s.text.slice(0, 40)}`)));
  const sensSel = h('select', { onChange: (e) => (S.sens = SENS[e.target.value]) }, [['high', 'حساس (عکس بیشتر)'], ['normal', 'معمولی'], ['low', 'کم‌حساس (فقط تغییر بزرگ)']].map(([v, l]) => h('option', { value: v, selected: SENS[v] === S.sens }, l)));
  S.ui = () => {
    clear(body);
    if (!supported()) body.append(h('div', { class: 'banner bad' }, 'این مرورگر یا این آدرس ضبط صفحه‌نمایش را پشتیبانی نمی‌کند. با Chrome یا Edge روی خود کامپیوتر (آدرس localhost) باز کنید؛ روی گوشی یا آدرس شبکه کار نمی‌کند.'));
    body.append(
      h('div', { class: 'banner info' }, 'دو حالت: ۱) فیلم راهنما را خودتان پخش کنید و هر جا مرحله عوض شد عکس بگیرید (یا ضبط خودکار را روشن کنید). ۲) کار را واقعاً انجام دهید و در هر مرحله عکس بگیرید. عکس‌ها فوراً ذخیره می‌شوند و آخر کار به مرحله‌ها اضافه می‌شوند.'),
      h('div', { class: 'card col' }, h('h3', {}, '۱) اتصال به صفحه‌نمایش'),
        live() ? h('div', { class: 'row' }, h('span', { class: 'badge ok' }, '✅ صفحه‌نمایش متصل است'), h('button', { class: 'btn sm', onClick: pickRegion }, S.region ? '🔲 تغییر ناحیه' : '🔲 انتخاب ناحیه'), S.region ? h('span', { class: 'badge' }, 'ناحیه‌ی انتخابی فعال') : h('span', { class: 'badge gray' }, 'کل تصویر')) : h('button', { class: 'btn primary', disabled: !supported(), onClick: connect }, '🖥️ انتخاب پنجره یا صفحه‌نمایش'),
        h('p', { class: 'hint' }, 'مرورگر می‌پرسد کدام صفحه/پنجره/تب را به اشتراک بگذارد؛ همان را انتخاب کنید که فیلم یا سامانه در آن است.')),
      h('div', { class: 'card col' }, h('h3', {}, '۲) تنظیم و شروع'),
        h('details', { class: 'drawer', open: S.drawer, onToggle: (e) => { S.drawer = e.target.open; } }, h('summary', {}, 'تنظیمات ضبط'), h('div', { class: 'col' },
        h('label', {}, 'عکس‌ها از کدام مرحله شروع شود'), startSel,
        h('div', { class: 'row' }, h('input', { type: 'checkbox', id: 'au2', checked: S.auto, onChange: (e) => setAuto(e.target.checked) }), h('label', { for: 'au2', style: 'margin:0' }, 'ضبط خودکار وقتی صفحه عوض شد و ثابت ماند')), sensSel,
        h('p', { class: 'hint' }, 'ضبط خودکار فقط وقتی صفحه حدود یک ثانیه ثابت بماند عکس می‌گیرد؛ در فیلم‌های پر‌تحرک دکمه‌ی دستی مطمئن‌تر است.'),
        h('label', {}, 'حساسیت «تکراری بودن» (بیشتر = سخت‌گیرتر)'), h('input', { type: 'range', min: 0, max: 20, value: S.dup, onInput: (e) => { S.dup = Number(e.target.value); } }))),
        h('div', { class: 'row' }, h('button', { class: 'btn good', disabled: !live(), onClick: () => capture() }, '📸 عکس بگیر'), h('button', { class: 'btn', disabled: !live(), onClick: floatingPanel }, '🪟 پنل شناور (بالای پنجره‌های دیگر)'), h('button', { class: 'btn primary', disabled: !S.caps.length, onClick: () => stop(true) }, `⏹ پایان و انتخاب مرحله‌ها (${fa(S.caps.length)})`))),
      S.caps.length ? h('div', { class: 'card col' }, h('h3', {}, `عکس‌های این نوبت (${fa(S.caps.length)})`), h('div', { class: 'thumbs' }, S.caps.map((c) => h('div', { class: 'col shot', style: 'gap:.1rem' }, xButton(() => removeCap(c)), h('img', { src: c.preview, alt: `عکس ${c.n}` }), h('span', { class: 'small' }, `#${fa(c.n)} ${c.reason === 'auto' ? '🤖' : '✋'} ${c.dup ? `⚠️ شبیه ${c.dup}` : ''}`), h('input', { type: 'text', placeholder: 'متن جایگزین (alt)', 'aria-label': `متن جایگزین عکس ${c.n}`, value: c.alt ?? '', onInput: (e) => { c.alt = e.target.value; } }), noteFields(c)))), h('button', { class: 'btn sm', onClick: undoLast }, '↩︎ حذف آخرین')) : null,
      h('a', { class: 'btn ghost', href: `#/capture/${code}/review` }, 'رفتن به انتخاب مرحله‌ها برای عکس‌های ضبط‌شده ←'));
  };
  view.append(h('div', { class: 'row' }, h('a', { class: 'btn sm ghost', href: `#/item/guides/${code}/steps` }, '→ برگشت به مراحل'), h('span', { class: 'grow' })), h('h1', {}, `ضبط تصویر — ${code}`), h('p', { class: 'muted' }, d.title), body);
  S.ui(); onLeave(() => { S.ui = null; });
}

// ---------- انتخاب مرحله برای هر عکس ----------
async function reviewView({ view, parts }) {
  const code = parts[1];
  const qs = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const [d, hs] = await Promise.all([api('GET', `/api/item/guides/${encodeURIComponent(code)}`), api('GET', `/api/item/guides/${encodeURIComponent(code)}/hashes`)]);
  const caps = d.drafts.filter((x) => /^cap-/.test(x.file)).sort((a, b) => a.file.localeCompare(b.file));
  const total = d.steps.length;
  if (!caps.length) return view.append(h('div', { class: 'empty' }, 'عکس ضبط‌شده‌ای نیست. ', h('a', { href: `#/capture/${code}` }, 'شروع ضبط')));
  const alts = caps.map((c) => S.caps.find((k) => k.rel === c.rel)?.alt ?? '');
  const hashes = caps.map((c) => hs.drafts[c.rel]);
  const notes = caps.map((c) => { const k = S.caps.find((x) => x.rel === c.rel); return { text: k?.text ?? '', hint: k?.hint ?? '', hintType: k?.hintType ?? 'tip' }; });
  const startN = Number(qs.get('start')) || (d.steps.find((s) => !s.image && !s.imageUrl)?.n ?? 1);
  const topN = Math.min(80, Math.max(total, startN + caps.length - 1));
  const blurs = caps.map(() => []);
  const dupNote = caps.map((c, i) => {
    const hits = [];
    for (const [n, hh] of Object.entries(hs.steps)) if (dist(hashes[i], hh) <= hs.dupDistance) hits.push(`مرحله‌ی ${fa(n)} (عکس فعلی)`);
    for (let j = 0; j < i; j++) if (dist(hashes[i], hashes[j]) <= hs.dupDistance) hits.push(`عکس ${fa(j + 1)}`);
    return hits;
  });
  let nxt = startN;
  const choice = caps.map((c, i) => (dupNote[i].length ? { mode: 'keep' } : { mode: 'step', n: nxt++ }));   // step | keep | delete
  const priv = h('input', { type: 'checkbox', id: 'pv2' });
  const info = h('div'), applyBtn = h('button', { class: 'btn primary', disabled: true }, '✅ ثبت در مرحله‌ها');
  const list = h('div', { class: 'col' });
  const refresh = () => {
    const used = new Map(), conflict = new Set(); let extra = 0;
    choice.forEach((c, i) => { if (c.mode !== 'step') return; if (used.has(c.n)) { conflict.add(i); conflict.add(used.get(c.n)); } else used.set(c.n, i); if (c.n > total) { extra = Math.max(extra, c.n - total); } });
    const noImg = d.steps.filter((s) => !(s.image || s.imageUrl) && !used.has(s.n)).map((s) => fa(s.n));
    clear(info);
    if (conflict.size) info.append(h('div', { class: 'banner bad' }, 'دو عکس برای یک مرحله انتخاب شده؛ برای هر مرحله فقط یک عکس. یکی را به مرحله‌ی دیگر ببرید یا «فقط نگه‌دار» کنید.'));
    if (extra) info.append(h('div', { class: 'banner' }, `عکس‌ها از تعداد مرحله‌ها (${fa(total)}) بیشترند: ${fa(extra)} مرحله‌ی تازه با متن «متن این مرحله را بنویسید» ساخته می‌شود. تا نوشتن متن، تأیید 🟡/🟢 ممکن نیست.`));
    const dups = dupNote.filter((x) => x.length).length; if (dups) info.append(h('div', { class: 'banner' }, `⚠️ ${fa(dups)} عکس شبیه عکس دیگری است. بررسی کنید و اگر تکراری است «حذف» یا «فقط نگه‌دار» بزنید.`));
    if (noImg.length) info.append(h('div', { class: 'banner info' }, `مرحله‌های ${noImg.join('، ')} عکس ندارند. مشکلی نیست؛ همه‌ی مرحله‌ها لازم نیست عکس داشته باشند.`));
    applyBtn.disabled = !!conflict.size || !priv.checked || !choice.some((c) => c.mode === 'step' || c.mode === 'delete');
    list.querySelectorAll('[data-i]').forEach((el) => el.style.borderColor = conflict.has(Number(el.dataset.i)) ? 'var(--bad)' : '');
  };
  priv.addEventListener('change', refresh);
  caps.forEach((c, i) => {
    const sel = h('select', { 'aria-label': `مرحله‌ی عکس ${i + 1}`, onChange: (e) => { const v = e.target.value; choice[i] = v === 'keep' ? { mode: 'keep' } : v === 'delete' ? { mode: 'delete' } : { mode: 'step', n: Number(v) }; refresh(); } },
      ...d.steps.map((s) => h('option', { value: s.n, selected: choice[i].mode === 'step' && choice[i].n === s.n }, `مرحله ${fa(s.n)}${s.image || s.imageUrl ? ' ⟲ جایگزین عکس فعلی' : ''} — ${s.text.slice(0, 34)}`)),
      ...Array.from({ length: Math.max(0, topN - total) }, (_, k) => total + 1 + k).map((n) => h('option', { value: n, selected: choice[i].mode === 'step' && choice[i].n === n }, `➕ مرحله‌ی تازه ${fa(n)}`)),
      h('option', { value: 'keep', selected: choice[i].mode === 'keep' }, 'فقط نگه‌دار (بدون مرحله)'), h('option', { value: 'delete' }, '🗑 حذف'));
    list.append(h('div', { class: 'card step shot', 'data-i': i }, xButton(() => { choice[i] = { mode: 'delete' }; list.querySelector(`[data-i="${i}"]`).hidden = true; refresh(); toast('عکس کنار گذاشته شد', { seconds: 4, action: { label: 'بازگردانی', run: () => { choice[i] = { mode: 'keep' }; const el = list.querySelector(`[data-i="${i}"]`); el.hidden = false; sel.value = 'keep'; refresh(); } } }); }), h('div', { class: 'pic', onClick: () => preview(c.preview) }, h('img', { src: c.preview, alt: `عکس ${i + 1}` })),
      h('div', { class: 'col' }, h('div', {}, h('b', {}, `عکس ${fa(i + 1)}`), ' ', dupNote[i].length ? h('span', { class: 'badge warn' }, `⚠️ شبیه ${dupNote[i].join('، ')}`) : null, blurs[i].length ? h('span', { class: 'badge ok' }, `${fa(blurs[i].length)} مورد تار/علامت`) : null),
        h('label', {}, 'برای کدام مرحله؟'), sel, h('input', { type: 'text', placeholder: 'متن جایگزین (alt)', value: alts[i], onInput: (e) => { alts[i] = e.target.value; } }), noteFields(notes[i]), h('div', { class: 'row' }, h('button', { class: 'btn sm', onClick: () => blurDialog(c.preview, blurs[i], () => toast(`${fa(blurs[i].length)} مورد روی عکس ${fa(i + 1)}`, { seconds: 2 })) }, 'تار و علامت‌گذاری')))));
  });
  view.append(h('div', { class: 'row' }, h('a', { class: 'btn sm ghost', href: `#/capture/${code}` }, '→ ضبط بیشتر'), h('a', { class: 'btn sm ghost', href: `#/item/guides/${code}/steps` }, 'مراحل')), h('h1', {}, `انتخاب مرحله برای ${fa(caps.length)} عکس — ${code}`), info, list,
    h('div', { class: 'card col' }, h('div', { class: 'row' }, priv, h('label', { for: 'pv2', style: 'margin:0' }, 'کد ملی، موبایل، رمز و کد پیامک در هیچ‌کدام از این عکس‌ها نیست یا تار شده است')), h('div', { class: 'row' }, applyBtn)));
  applyBtn.addEventListener('click', async () => {
    applyBtn.disabled = true;
    try {
      const items = choice.map((c, i) => (c.mode === 'step' ? { rel: caps[i].rel, n: c.n, blur: blurs[i], alt: alts[i], text: notes[i].text, hint: { type: notes[i].hintType, text: notes[i].hint } } : null)).filter(Boolean);
      const r = items.length ? await api('POST', `/api/item/guides/${encodeURIComponent(code)}/assign`, { items, addSteps: true }) : { assigned: 0 };
      for (let i = 0; i < caps.length; i++) if (choice[i].mode === 'delete') await api('DELETE', `/api/draft?rel=${encodeURIComponent(caps[i].rel)}`);
      await loadItems(); S.caps = []; S.known = [];
      toast(`${fa(r.assigned)} عکس ثبت شد${r.addedSteps ? ` (${fa(r.addedSteps)} مرحله‌ی تازه)` : ''} ✓`, { kind: 'okk', seconds: 5, action: { label: 'بازگردانی', run: () => undo(r.snapshotId) } });
      location.hash = `#/item/guides/${code}/steps`;
    } catch (e) { errToast(e); refresh(); }
  });
  refresh();
}
function preview(src) { modal('عکس', (box) => box.append(h('img', { src, alt: '', style: 'max-width:100%;border-radius:10px' }))); }
function blurDialog(src, rects, done) {
  modal('تار و علامت‌گذاری عکس', (box, close) => {
    const img = h('img', { src, alt: '' }), cv = h('canvas'), stage = h('div', { class: 'stage' }, img, cv);
    const ann = annotator(img, cv, rects);
    img.addEventListener('load', ann.redraw);
    box.append(ann.toolbar, stage, h('div', { class: 'row', style: 'margin-top:.8rem' }, h('button', { class: 'btn primary', onClick: () => { close(); done(); } }, 'تأیید')));
  });
}
