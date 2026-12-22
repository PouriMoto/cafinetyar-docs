import { h, clear, api, toast, errToast, modal, confirmBox, qBadge, toneBadge, fa, when, fmtSize, copy } from './lib.js';
import { state, loadItems, undo } from './app.js';
import { runJobUI } from './ops.js';

const TABS = [['overview', 'نمای کلی'], ['fields', 'اطلاعات صفحه'], ['steps', 'مراحل و عکس'], ['video', 'فیلم'], ['text', 'متن صفحه'], ['faq', 'پرسش‌ها'], ['cover', 'تصویر شاخص'], ['attach', 'پیوست‌ها'], ['review', 'بازبینی'], ['history', 'تاریخچه']];
const REVIEW_STEPS = [
  'سامانه‌ی رسمی را باز کردم و مرحله‌های متن را یکی‌یکی با صفحه‌ی واقعی مقایسه کردم (نام دکمه‌ها و ترتیب).',
  'نام سامانه و آدرس رسمی درست است.',
  'هیچ مبلغ، مهلت یا عدد کهنه‌ای در متن نیست (قیمت خدمات ما هم نیامده).',
  'مدارک لازم، زمان لازم و جاهایی که کاربر معمولاً گیر می‌کند درست نوشته شده.',
  'روش ارائه (آنلاین / حضوری بندرعباس) درست انتخاب شده.',
  'لحن مشتری‌محور است، نه اپراتورمحور.',
];

export async function itemView(ctx) {
  const { view, parts } = ctx;
  const [, type, code, tabIn] = parts;
  let d = await api('GET', `/api/item/${encodeURIComponent(type)}/${encodeURIComponent(code)}`);
  api('POST', '/api/seen', { type, code }).then(() => loadItems()).catch(() => {});
  const tab = TABS.some((t) => t[0] === tabIn) ? tabIn : 'overview';
  const tabs = type === 'guides' ? TABS : TABS.filter((t) => t[0] !== 'review');
  const body = h('div');
  const reload = async () => { d = await api('GET', `/api/item/${encodeURIComponent(type)}/${encodeURIComponent(code)}`); await loadItems(); paint(); };
  const saved = (r, label = 'ذخیره شد ✓') => { toast(label, { kind: 'okk', seconds: 5, action: r?.snapshotId ? { label: 'بازگردانی', run: () => undo(r.snapshotId) } : null }); };

  const paint = () => {
    clear(body);
    ({ overview, faq, text, cover, fields, steps, video, attach, review, history }[tab])(d, { body, reload, saved, type, code, ctx });
  };
  view.append(
    h('div', { class: 'row' }, h('a', { class: 'btn sm ghost', href: `#/items/${type}` }, '→ برگشت به فهرست'), h('span', { class: 'grow' }), d.flags.changed ? h('span', { class: 'badge warn' }, 'این فایل بیرون از داشبورد تغییر کرده بود') : null),
    h('h1', {}, h('span', { class: 'kbd' }, d.code), ' ', d.title),
    h('div', { class: 'row' }, qBadge(d.quality), type === 'guides' ? toneBadge(d.tone) : null, d.priority ? h('span', { class: 'badge gray' }, `اولویت ${d.priority}`) : null, d.errors.map((e) => h('span', { class: 'badge bad' }, e))),
    h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([k, l]) => h('button', { role: 'tab', class: k === tab ? 'on' : '', onClick: () => (location.hash = `#/item/${type}/${code}/${k}`) }, l))), body);
  paint();
}

// ---------- نمای کلی ----------
function overview(d, { type, body }) {
  const g = type === 'guides';
  const gates = g ? [
    ['اطلاعات صفحه درست خوانده می‌شود', !d.errors.length],
    ['لحن کاربرمحور است', d.tone === 'done', d.tone === 'pending' ? 'متن مرحله‌ها باید اول بازنویسی شود' : ''],
    [`مرحله‌ها: ${fa(d.steps.length)} · دارای عکس: ${fa(d.steps.filter((s) => s.image || s.imageUrl).length)}`, d.steps.some((s) => s.image || s.imageUrl)],
    ['ویدیو دارد (اختیاری)', !!d.video],
    ['وضعیت تأیید', d.quality !== 'draft'],
  ] : [['اطلاعات صفحه درست خوانده می‌شود', !d.errors.length]];
  const next = !g ? null : d.tone === 'pending' ? ['⏳ اول متن باید بازنویسی شود (در بخش «کارها»، بازنویسی)', '#/commands']
    : d.quality === 'draft' ? ['✅ بازبینی کن و 🟡 بزن', `#/item/${type}/${d.code}/review`]
    : d.quality === 'verified-text' ? ['📷 عکس مرحله‌ها را اضافه کن', `#/item/${type}/${d.code}/steps`] : ['🎉 این راهنما کامل است', null];
  return body.append(
    h('div', { class: 'card col' }, h('h3', {}, 'وضعیت'), gates.map(([t, ok, note]) => h('div', { class: 'row' }, h('span', {}, ok ? '✅' : '⬜'), h('span', {}, t), note ? h('span', { class: 'muted small' }, `— ${note}`) : null)),
      next ? (next[1] ? h('a', { class: 'btn primary', href: next[1] }, next[0]) : h('div', { class: 'banner ok' }, next[0])) : null),
    h('div', { class: 'card col' }, h('h3', {}, 'پیش‌نمایش در سایت'), h('button', { class: 'btn', onClick: async () => {
      let svc = (await api('GET', '/api/commands')).running[0];
      if (!svc) { toast('پیش‌نمایش روشن می‌شود…', { seconds: 3 }); await runJobUI({ script: 'dev', label: 'پیش‌نمایش زنده', quiet: true }); await new Promise((r) => setTimeout(r, 6000)); svc = (await api('GET', '/api/commands')).running[0]; }
      if (!svc?.url) return toast('هنوز آماده نیست؛ چند ثانیه‌ی دیگر دوباره بزنید.', { seconds: 5 });
      const base = svc.url.replace(/\/?$/, '/');
      window.open(`${base}${type === 'guides' ? `guides/${d.category}/${d.code.toLowerCase()}/` : ''}`, '_blank', 'noopener');
    } }, '🌐 باز کردن صفحه در پیش‌نمایش')),
    h('details', { class: 'card' }, h('summary', {}, `متن صفحه (${fa(d.bodyLength)} نویسه، شروع)`), h('pre', { class: 'out', style: 'direction:rtl;text-align:right' }, d.bodyPreview), h('p', { class: 'hint' }, 'ویرایش متن بلند فعلاً با ویرایشگر خودتان یا هوش مصنوعی انجام می‌شود؛ داشبورد فیلدها، مرحله‌ها، عکس و وضعیت را مدیریت می‌کند.')),
    h('p', { class: 'muted small' }, `فایل: ${d.file}`));
}

// ---------- فیلدها ----------
function fields(d, { body, saved, reload, type, code }) {
  const inputs = {};
  const form = h('form', { class: 'card col', onSubmit: async (e) => {
    e.preventDefault();
    const changed = {};
    for (const f of d.fields) { const v = f.kind === 'b' ? inputs[f.key].checked : inputs[f.key].value; if (v !== (f.value ?? (f.kind === 'b' ? false : ''))) changed[f.key] = v; }
    if (!Object.keys(changed).length) return toast('تغییری برای ذخیره نیست', { seconds: 2 });
    try { const r = await api('PUT', `/api/item/${type}/${code}/fields`, { fields: changed }); saved(r); await reload(); } catch (err) { errToast(err); }
  } });
  for (const f of d.fields) {
    let el;
    if (f.kind === 'b') el = h('input', { type: 'checkbox', checked: !!f.value });
    else if (f.options) el = h('select', {}, f.options.map((o) => h('option', { value: o.value, selected: o.value === f.value }, o.label)));
    else if (['quickAnswer', 'description'].includes(f.key)) el = h('textarea', { value: f.value ?? '', maxlength: f.key === 'quickAnswer' ? 400 : 600 });
    else el = h('input', { type: f.key === 'official' ? 'url' : 'text', value: f.value ?? '', dir: f.key === 'official' ? 'ltr' : null });
    el.id = `f_${f.key}`; inputs[f.key] = el;
    form.append(f.kind === 'b' ? h('div', { class: 'row' }, el, h('label', { for: el.id, style: 'margin:0' }, f.label)) : h('div', {}, h('label', { for: el.id }, f.label), el, f.key === 'quickAnswer' ? h('p', { class: 'hint' }, 'یک تا سه جمله‌ی مستقیم؛ همان پاسخی که بالای صفحه و در گوگل دیده می‌شود.') : null));
  }
  form.append(h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'submit' }, 'ذخیره'), h('span', { class: 'muted small' }, 'پیش از هر ذخیره نسخه‌ی پشتیبان گرفته می‌شود و ۵ ثانیه فرصت بازگردانی دارید.')));
  body.append(form);
}

// ---------- مراحل و عکس ----------
function steps(d, { body, reload, saved, type, code }) {
  if (!d.steps.length) return body.append(h('div', { class: 'empty' }, 'در متن این راهنما بخش «مراحل» پیدا نشد؛ ابتدا باید متن مرحله‌ها نوشته شود.'));
  const draftsN = d.drafts.length;
  const hintState = new Map(d.steps.map((s) => [s.n, { type: s.hint?.type ?? '', text: s.hint?.text ?? '', alt: s.alt ?? '' }]));
  body.append(h('div', { class: 'row' }, h('a', { class: 'btn good', href: `#/capture/${code}` }, '🎥 ضبط تصویر از صفحه‌نمایش (فیلم یا انجام واقعی کار)')), h('div', { class: 'banner info' }, 'برای هر مرحله عکس بگذارید (آپلود، چسباندن، لینک یا از عکس‌های خودکار/فیلم). حتماً اطلاعات شخصی را تار کنید.'));
  if (draftsN) body.append(h('div', { class: 'banner ok' }, `📥 ${fa(draftsN)} عکس پیش‌نویس (از عکس خودکار یا فیلم) آماده‌ی انتخاب است؛ در پنجره‌ی هر مرحله «از پیش‌نویس‌ها» را بزنید.`));
  for (const s of d.steps) {
    const hs = hintState.get(s.n);
    const pic = h('div', { class: 'pic', tabindex: 0, role: 'button', 'aria-label': `عکس مرحله ${s.n}`, onClick: () => imageDialog(d, s, { reload, saved, type, code }), onKeydown: (e) => { if (e.key === 'Enter') imageDialog(d, s, { reload, saved, type, code }); } },
      s.preview ? h('img', { src: s.preview, alt: s.alt }) : s.imageUrl ? h('img', { src: s.imageUrl, alt: s.alt, referrerpolicy: 'no-referrer' }) : h('span', {}, '➕ افزودن عکس'));
    const sel = h('select', { 'aria-label': 'نوع نکته', onChange: (e) => (hs.type = e.target.value) }, h('option', { value: '' }, 'بدون نکته'), h('option', { value: 'tip', selected: hs.type === 'tip' }, '💡 نکته'), h('option', { value: 'danger', selected: hs.type === 'danger' }, '⚠️ هشدار'));
    body.append(h('div', { class: 'card step' }, pic, h('div', { class: 'col' },
      h('div', {}, h('span', { class: 'num' }, fa(s.n)), s.text || '(متن مرحله خوانده نشد)'),
      s.image || s.imageUrl ? h('div', {}, h('label', {}, 'متن جایگزین عکس'), h('input', { type: 'text', value: hs.alt, onInput: (e) => (hs.alt = e.target.value) })) : null,
      h('div', { class: 'row' }, sel, h('input', { type: 'text', class: 'grow', placeholder: 'متن نکته یا هشدار برای کاربر…', value: hs.text, style: 'flex:1;min-width:180px', onInput: (e) => (hs.text = e.target.value) })),
      h('div', { class: 'row' }, h('button', { class: 'btn sm primary', onClick: () => imageDialog(d, s, { reload, saved, type, code }) }, s.image || s.imageUrl ? '🖼️ تعویض عکس' : '🖼️ افزودن عکس'),
        s.image || s.imageUrl ? h('button', { class: 'btn sm danger', onClick: async () => { if (!await confirmBox('حذف عکس', `عکس مرحله ${fa(s.n)} از راهنما برداشته شود؟ (فایل در نسخه‌ی پشتیبان می‌ماند)`, 'حذف', true)) return; await saveSteps(d, hintState, { remove: s.n }, { reload, saved, type, code }); } }, 'حذف عکس') : null))));
  }
  body.append(h('div', { class: 'row', style: 'position:sticky;bottom:80px' }, h('button', { class: 'btn good', onClick: () => saveSteps(d, hintState, {}, { reload, saved, type, code }) }, '💾 ذخیره‌ی نکته‌ها و متن‌های جایگزین')));
}
async function saveSteps(d, hintState, { remove }, { reload, saved, type, code }) {
  const list = d.steps.map((s) => {
    const hs = hintState.get(s.n);
    const o = { n: s.n, image: s.n === remove ? null : s.image, imageUrl: s.n === remove ? null : s.imageUrl, alt: hs.alt || s.alt };
    if (hs.type && hs.text.trim()) o.hint = { type: hs.type, text: hs.text.trim() };
    return o;
  });
  try { const r = await api('PUT', `/api/item/${type}/${code}/steps`, { steps: list }); saved(r); await reload(); } catch (e) { errToast(e); }
}

// ---------- پنجره‌ی عکس ----------
function imageDialog(d, step, { reload, saved, type, code }) {
  modal(`عکس مرحله ${fa(step.n)}`, (box, close) => {
    const S = { src: null, file: null, link: null, draft: null, mode: 'download', rects: [], tab: 'upload' };
    const stage = h('div', { class: 'stage', hidden: true }), canvas = h('canvas'), img = h('img', { alt: '' });
    stage.append(img, canvas);
    const alt = h('input', { type: 'text', value: step.alt || `نمایی از مرحله ${step.n}: ${(step.text || '').slice(0, 70)}` });
    const privacy = h('input', { type: 'checkbox', id: 'pv' }), own = h('input', { type: 'checkbox', id: 'own' });
    const saveBtn = h('button', { class: 'btn primary', disabled: true }, 'ذخیره‌ی عکس');
    const err = h('div', { class: 'field-err' });
    const ownRow = h('div', { class: 'row', hidden: true }, own, h('label', { for: 'own', style: 'margin:0' }, 'این عکس متعلق به خودم است یا اجازه‌ی استفاده دارم'));
    const refresh = () => { saveBtn.disabled = !(S.src && privacy.checked && alt.value.trim().length >= 3 && (S.mode !== 'keep' || own.checked)); };
    [privacy, own, alt].forEach((e) => e.addEventListener('input', refresh));
    // رسم ناحیه‌ی تار
    const redraw = (cur) => {
      const w = img.clientWidth || 1, hh = img.clientHeight || 1; canvas.width = w; canvas.height = hh;
      const c = canvas.getContext('2d'); c.clearRect(0, 0, w, hh); c.lineWidth = 3; c.strokeStyle = '#ef4444'; c.fillStyle = 'rgba(239,68,68,.25)';
      for (const r of [...S.rects, ...(cur ? [cur] : [])]) { c.fillRect(r.x * w, r.y * hh, r.w * w, r.h * hh); c.strokeRect(r.x * w, r.y * hh, r.w * w, r.h * hh); }
    };
    let drag = null;
    const pt = (e) => { const b = canvas.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) }; };
    canvas.addEventListener('pointerdown', (e) => { if (S.mode === 'keep') return; canvas.setPointerCapture(e.pointerId); drag = pt(e); });
    canvas.addEventListener('pointermove', (e) => { if (!drag) return; const p = pt(e); redraw({ x: Math.min(drag.x, p.x), y: Math.min(drag.y, p.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y) }); });
    canvas.addEventListener('pointerup', (e) => { if (!drag) return; const p = pt(e); const r = { x: Math.min(drag.x, p.x), y: Math.min(drag.y, p.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y) }; drag = null; if (r.w > 0.01 && r.h > 0.01) S.rects.push(r); redraw(); });
    const show = (src) => { S.src = src; S.rects = []; img.onload = () => { stage.hidden = false; redraw(); refresh(); }; img.src = src; };
    // منبع ۱: آپلود/چسباندن
    const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', 'aria-label': 'انتخاب عکس' });
    const take = (f) => { if (!f) return; if (f.size > 12 * 1024 * 1024) return (err.textContent = 'حجم عکس بیش از ۱۲ مگابایت است'); S.file = f; S.link = null; S.draft = null; S.mode = 'download'; ownRow.hidden = true; show(URL.createObjectURL(f)); };
    file.addEventListener('change', () => take(file.files[0]));
    const onPaste = (e) => { const it = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/')); if (it) { e.preventDefault(); sw('upload'); take(it.getAsFile()); } };
    document.addEventListener('paste', onPaste);
    const drop = h('div', { class: 'pic', style: 'aspect-ratio:auto;padding:1.2rem', onDragover: (e) => e.preventDefault(), onDrop: (e) => { e.preventDefault(); take(e.dataTransfer.files[0]); } }, 'عکس را اینجا بکشید، یا Ctrl+V بزنید (چسباندن از کلیپ‌بورد)، یا انتخاب کنید:', file);
    // منبع ۲: لینک
    const url = h('input', { type: 'url', placeholder: 'https://…/عکس.png', dir: 'ltr' });
    const modeSel = h('select', {}, h('option', { value: 'download' }, 'دانلود و در پروژه ذخیره شود (پیشنهادی)'), h('option', { value: 'keep' }, 'فقط لینک نگه داشته شود (عکس جای دیگری می‌ماند)'));
    modeSel.addEventListener('change', () => { S.mode = modeSel.value; ownRow.hidden = S.mode !== 'keep'; stage.querySelector('canvas').style.display = S.mode === 'keep' ? 'none' : ''; refresh(); });
    const probe = h('button', { class: 'btn', onClick: async (ev) => { ev.preventDefault(); err.textContent = ''; try { const r = await api('POST', '/api/probe-image', { url: url.value.trim() }); S.link = url.value.trim(); S.file = null; S.draft = null; show(r.preview); toast(`عکس معتبر است (${fmtSize(r.size)})`, { kind: 'okk', seconds: 3 }); } catch (e2) { err.textContent = e2.message; } } }, 'بررسی و پیش‌نمایش');
    // منبع ۳: پیش‌نویس‌ها
    const thumbs = h('div', { class: 'thumbs' }, d.drafts.map((x) => h('img', { src: x.preview, alt: x.file, title: `${x.kind === 'shots' ? 'عکس خودکار' : 'از فیلم'} · ${x.file}`, onClick: (e) => { thumbs.querySelectorAll('img').forEach((i) => i.classList.remove('sel')); e.target.classList.add('sel'); S.draft = x.rel; S.file = null; S.link = null; S.mode = 'download'; ownRow.hidden = true; show(x.preview); } })));
    const panes = { upload: h('div', { class: 'col' }, drop), link: h('div', { class: 'col' }, h('label', {}, 'آدرس عکس'), url, modeSel, probe, h('p', { class: 'hint' }, 'اگر عکس را در مخزن یا سرور دیگری گذاشته‌اید، لینک مستقیم آن را بدهید.')), draft: h('div', { class: 'col' }, d.drafts.length ? thumbs : h('p', { class: 'muted' }, 'هنوز عکس پیش‌نویسی نیست. از «عکس خودکار» یا بخش «فیلم» بسازید.')) };
    const tabBar = h('div', { class: 'tabs' }); const paneBox = h('div');
    const sw = (k) => { S.tab = k; clear(paneBox); paneBox.append(panes[k]); tabBar.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.k === k)); };
    for (const [k, l] of [['upload', '⬆️ آپلود / چسباندن'], ['link', '🔗 از لینک'], ['draft', `📥 از پیش‌نویس‌ها (${fa(d.drafts.length)})`]]) tabBar.append(h('button', { 'data-k': k, onClick: () => sw(k) }, l));
    saveBtn.addEventListener('click', async () => {
      err.textContent = ''; saveBtn.disabled = true; const blur = JSON.stringify(S.rects.map((r) => ({ x: +r.x.toFixed(4), y: +r.y.toFixed(4), w: +r.w.toFixed(4), h: +r.h.toFixed(4) })));
      try {
        let r;
        const base = `/api/item/${type}/${code}`;
        if (S.file) r = await api('POST', `${base}/step-image?n=${step.n}&alt=${encodeURIComponent(alt.value.trim())}&blur=${encodeURIComponent(blur)}`, undefined, { raw: S.file });
        else if (S.link) r = await api('POST', `${base}/step-image-link`, { n: step.n, url: S.link, alt: alt.value.trim(), mode: S.mode, blur: S.rects });
        else if (S.draft) r = await api('POST', `${base}/step-image-draft`, { n: step.n, rel: S.draft, alt: alt.value.trim(), blur: S.rects });
        close(); saved(r, `عکس مرحله ${fa(step.n)} ذخیره شد ✓`); await reload();
      } catch (e2) { err.textContent = e2.message; refresh(); }
    });
    const closeAll = () => document.removeEventListener('paste', onPaste);
    box.querySelector('button[aria-label="بستن"]').addEventListener('click', closeAll); saveBtn.addEventListener('click', closeAll);
    box.append(tabBar, paneBox, ownRow, stage,
      h('p', { class: 'hint' }, 'برای پنهان‌کردن کد ملی، موبایل یا رمز: روی عکس بکشید تا کادر قرمز بسازید؛ هنگام ذخیره آن ناحیه تار می‌شود.'),
      h('div', { class: 'row' }, h('button', { class: 'btn sm', onClick: () => { S.rects = []; redraw(); } }, 'پاک کردن ناحیه‌های تار'), h('button', { class: 'btn sm', onClick: () => { S.rects.pop(); redraw(); } }, 'برگرداندن آخرین')),
      h('label', {}, 'متن جایگزین (برای کسی که عکس را نمی‌بیند)'), alt,
      h('div', { class: 'row', style: 'margin-top:.6rem' }, privacy, h('label', { for: 'pv', style: 'margin:0' }, 'کد ملی، موبایل، رمز و کد پیامک در عکس نیست یا تار شده است')),
      err, h('div', { class: 'row', style: 'margin-top:.8rem' }, saveBtn));
    sw(d.drafts.length ? 'draft' : 'upload');
  });
}

// ---------- فیلم ----------
function video(d, { body, reload, saved, type, code }) {
  const v = d.video ?? {};
  const today = new Date().toISOString().slice(0, 10);
  const f = { provider: h('select', {}, h('option', { value: 'aparat', selected: v.provider !== 'mp4' }, 'آپارات'), h('option', { value: 'mp4', selected: v.provider === 'mp4' }, 'فایل mp4')), id: h('input', { type: 'text', value: v.id ?? '', dir: 'ltr', placeholder: 'مثلاً Ps93B' }), src: h('input', { type: 'text', value: v.src ?? '', dir: 'ltr', placeholder: '/videos/TAX-011.mp4' }), title: h('input', { type: 'text', value: v.title ?? '' }), duration: h('input', { type: 'text', value: v.duration ?? '', dir: 'ltr', placeholder: 'PT2M30S' }), uploaded: h('input', { type: 'text', value: v.uploaded ?? today, dir: 'ltr' }) };
  body.append(h('div', { class: 'card col' }, h('h3', {}, 'ویدیوی بالای راهنما'),
    h('label', {}, 'منبع'), f.provider, h('label', {}, 'شناسه‌ی آپارات (بخش آخر آدرس aparat.com/v/…)'), f.id, h('label', {}, 'یا آدرس فایل mp4'), f.src, h('label', {}, 'عنوان ویدیو'), f.title,
    h('div', { class: 'row' }, h('div', {}, h('label', {}, 'مدت (اختیاری)'), f.duration), h('div', {}, h('label', {}, 'تاریخ بارگذاری (میلادی)'), f.uploaded)),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onClick: async () => { try { const r = await api('PUT', `/api/item/${type}/${code}/video`, { video: { provider: f.provider.value, id: f.id.value.trim(), src: f.src.value.trim(), title: f.title.value.trim(), duration: f.duration.value.trim() || undefined, uploaded: f.uploaded.value.trim() } }); saved(r); await reload(); } catch (e) { errToast(e); } } }, 'ذخیره‌ی ویدیو'),
      d.video ? h('button', { class: 'btn danger', onClick: async () => { if (!await confirmBox('برداشتن ویدیو', 'ویدیو از بالای راهنما برداشته شود؟', 'بردار', true)) return; const r = await api('PUT', `/api/item/${type}/${code}/video`, { video: null }); saved(r); await reload(); } }, 'برداشتن ویدیو') : null)));
  // فیلم ضبط‌شده برای گرفتن عکس مرحله‌ها
  const vids = d.videos;
  const up = h('input', { type: 'file', accept: 'video/mp4,video/webm,video/quicktime,video/x-matroska' });
  const prog = h('progress', { max: 100, value: 0, hidden: true, style: 'width:100%' });
  const sel = h('select', {}, vids.map((x) => h('option', { value: x.file }, `${x.file} (${fmtSize(x.size)})`)));
  const sens = h('input', { type: 'number', step: '0.01', min: '0.01', max: '0.9', value: '0.08' }), every = h('input', { type: 'number', min: '0', max: '60', value: '0' }), max = h('input', { type: 'number', min: '1', max: '60', value: '30' });
  body.append(h('div', { class: 'card col' }, h('h3', {}, '🎬 گرفتن عکس مرحله‌ها از فیلم ضبط‌شده'), h('p', { class: 'hint' }, 'فیلم صفحه‌ی خودتان را بارگذاری کنید؛ داشبورد هر جا صفحه عوض شود یک عکس جدا می‌کند. فیلم فقط روی همین کامپیوتر می‌ماند و وارد سایت نمی‌شود.'),
    h('div', { class: 'row' }, up, h('button', { class: 'btn', onClick: () => {
      const file = up.files[0]; if (!file) return toast('اول فیلم را انتخاب کنید', { seconds: 3 });
      prog.hidden = false; const x = new XMLHttpRequest(); x.open('POST', `/api/item/${type}/${code}/video-upload?name=${encodeURIComponent(file.name)}`); x.setRequestHeader('x-requested-with', 'dashboard'); x.setRequestHeader('content-type', 'application/octet-stream');
      x.upload.onprogress = (e) => { if (e.lengthComputable) prog.value = (e.loaded / e.total) * 100; };
      x.onload = async () => { prog.hidden = true; if (x.status === 200) { toast('فیلم بارگذاری شد ✓', { kind: 'okk' }); await reload(); } else { let m = 'بارگذاری ناموفق بود'; try { m = JSON.parse(x.responseText).error; } catch { /* */ } errToast(new Error(m)); } };
      x.onerror = () => { prog.hidden = true; errToast(new Error('ارتباط قطع شد')); }; x.send(file);
    } }, '⬆️ بارگذاری فیلم')), prog,
    vids.length ? h('div', { class: 'col' }, h('video', { controls: true, preload: 'metadata', src: vids[0].preview, style: 'width:100%;max-height:340px;border-radius:12px;background:#000' }),
      h('label', {}, 'فیلم'), sel,
      h('details', {}, h('summary', {}, 'تنظیم دقیق‌تر'), h('label', {}, 'حساسیت تشخیص تغییر صفحه (کمتر = عکس بیشتر)'), sens, h('label', {}, 'یا هر چند ثانیه یک عکس (۰ = خودکار)'), every, h('label', {}, 'حداکثر تعداد عکس'), max),
      h('button', { class: 'btn primary', onClick: async () => { await runJobUI({ script: 'frames', label: 'گرفتن عکس از فیلم', params: { code, video: sel.value, sens: sens.value, every: every.value, max: max.value }, onDone: reload }); } }, '📸 عکس‌ها را بیرون بکش')) : h('p', { class: 'muted' }, 'هنوز فیلمی برای این راهنما بارگذاری نشده.'),
    h('p', { class: 'hint' }, 'ffmpeg باید نصب باشد. ویندوز: winget install ffmpeg')));
}

// ---------- پیوست‌ها ----------
function attach(d, { body, reload, saved, type, code }) {
  const kinds = { checklist: 'چک‌لیست', pledge: 'تعهدنامه', form: 'فرم', other: 'سایر' };
  const file = h('input', { type: 'file', accept: '.txt,.md,.docx,.pdf', multiple: true }), title = h('input', { type: 'text', placeholder: 'مثلاً «تعهدنامه‌ی محضری»' }), kind = h('select', {}, Object.entries(kinds).map(([k, v]) => h('option', { value: k }, v))), dl = h('input', { type: 'checkbox', checked: true, id: 'dl' });
  body.append(h('div', { class: 'banner info' }, 'پیوست‌ها (تعهدنامه، چک‌لیست، فرم) ذخیره می‌شوند؛ فایل‌هایی که دانلودشان مجاز است پایین صفحه‌ی راهنما نمایش داده می‌شوند.'),
    h('div', { class: 'card col' }, h('h3', {}, 'افزودن پیوست'), h('label', {}, 'فایل‌ها (چندتایی هم می‌شود؛ txt، md، docx، pdf؛ هرکدام تا ۲۰ مگابایت؛ عنوان فقط برای انتخاب تکی)'), file, h('label', {}, 'عنوان'), title, h('label', {}, 'نوع'), kind,
      h('div', { class: 'row' }, dl, h('label', { for: 'dl', style: 'margin:0' }, 'بازدیدکننده بتواند دانلود کند')),
      h('button', { class: 'btn primary', onClick: async () => { const list = [...file.files]; if (!list.length) return toast('فایل را انتخاب کنید', { seconds: 3 }); try { for (const f of list) { const r = await api('POST', `/api/item/${type}/${code}/attachment?name=${encodeURIComponent(f.name)}&title=${encodeURIComponent(list.length === 1 ? title.value : '')}&kind=${kind.value}&downloadable=${dl.checked ? 1 : 0}`, undefined, { raw: f }); saved(r, `${f.name} ذخیره شد ✓`); } } catch (e) { errToast(e); } await reload(); } }, 'بارگذاری')),
    d.attachments.length ? h('div', { class: 'col' }, d.attachments.map((a) => h('div', { class: 'card row' }, h('span', { class: 'badge' }, kinds[a.kind] ?? a.kind), h('b', { class: 'grow' }, a.title), h('span', { class: 'muted small' }, fmtSize(a.size)), h('a', { class: 'btn sm', href: a.url, target: '_blank', rel: 'noopener' }, 'باز کردن'),
      h('button', { class: 'btn sm danger', onClick: async () => { if (!await confirmBox('حذف پیوست', `«${a.title}» حذف شود؟`, 'حذف', true)) return; const r = await api('DELETE', `/api/item/${type}/${code}/attachment?file=${encodeURIComponent(a.file)}`); saved(r); await reload(); } }, 'حذف')))) : h('div', { class: 'empty' }, 'هنوز پیوستی ندارد.'));
}

// ---------- بازبینی ----------
function review(d, { body, reload, saved, type, code }) {
  const key = `cd_review_${code}`;
  let ticks = []; try { ticks = JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { /* */ }
  const setBtn = (v, label, cls) => h('button', { class: `btn ${cls}`, id: `q_${v}`, onClick: async () => { try { const r = await api('PUT', `/api/item/${type}/${code}/quality`, { value: v }); saved(r, `وضعیت: ${label}`); if (v !== 'draft') localStorage.removeItem(key); await reload(); } catch (e) { errToast(e); } } }, label);
  const b1 = setBtn('verified-text', '🟡 تأییدشده (متن)', 'good'), b2 = setBtn('verified-visual', '🟢 تأییدشده (تصویری)', 'primary'), b0 = setBtn('draft', '🔴 برگشت به پیش‌نویس', 'ghost');
  const upd = () => { const all = ticks.length === REVIEW_STEPS.length; b1.disabled = !all || d.tone !== 'done' || d.quality === 'verified-text'; b2.disabled = !all || d.tone !== 'done' || !d.steps.some((s) => s.image || s.imageUrl) || d.quality === 'verified-visual'; };
  body.append(d.tone === 'pending' ? h('div', { class: 'banner' }, '⏳ لحن متن مرحله‌ها هنوز اپراتوری است. تا بازنویسی نشود، تأیید ممکن نیست (بازبینی پیش از بازنویسی دوباره‌کاری است).') : null,
    d.official ? h('div', { class: 'card row' }, h('span', {}, 'سامانه‌ی رسمی:'), h('a', { class: 'btn', href: d.official, target: '_blank', rel: 'noopener', dir: 'ltr' }, `${d.official} ↗`)) : h('div', { class: 'banner info' }, 'آدرس رسمی سامانه در «اطلاعات صفحه» ثبت نشده.'),
    h('div', { class: 'card col' }, h('h3', {}, 'چک‌لیست بازبینی (حدود ۱۰ تا ۱۵ دقیقه)'), REVIEW_STEPS.map((t, i) => h('div', { class: 'row' }, h('input', { type: 'checkbox', id: `rv${i}`, checked: ticks.includes(i), onChange: (e) => { ticks = e.target.checked ? [...new Set([...ticks, i])] : ticks.filter((x) => x !== i); localStorage.setItem(key, JSON.stringify(ticks)); upd(); } }), h('label', { for: `rv${i}`, style: 'margin:0;font-weight:500' }, t))),
      h('div', { class: 'row', style: 'margin-top:.6rem' }, b1, b2, d.quality !== 'draft' ? b0 : null),
      h('p', { class: 'hint' }, '🟡 فقط وقتی همه‌ی مورد‌ها تیک خورده و لحن کامل است فعال می‌شود. 🟢 علاوه بر آن حداقل یک عکس مرحله لازم دارد.')));
  upd();
}

// ---------- تاریخچه ----------
function history(d, { body, saved }) {
  if (!d.log.length) return body.append(h('div', { class: 'empty' }, 'هنوز تغییری از داشبورد برای این مورد ثبت نشده.'));
  body.append(h('div', { class: 'col' }, d.log.map((e) => h('div', { class: 'card row' }, h('span', { class: 'muted small' }, when(e.time)), h('b', { class: 'grow' }, e.summary ?? e.action), h('span', { class: 'muted small' }, e.actor),
    e.snapshotId ? h('button', { class: 'btn sm', onClick: async () => { if (await confirmBox('بازگردانی', `به حالت پیش از «${e.summary ?? e.action}» برگردیم؟ (خودِ بازگردانی هم برگشت‌پذیر است)`, 'بازگردانی')) await undo(e.snapshotId); } }, '↩︎ بازگردانی') : null))));
}

function cover(d, { body, reload, saved, type, code }) {
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' }), alt = h('input', { type: 'text', placeholder: 'مثلاً «صفحه‌ی ورود سامانه‌ی ثنا»' });
  body.append(h('div', { class: 'card col' }, h('h3', {}, 'تصویر شاخص'), h('p', { class: 'hint' }, 'عکس افقی (مثلاً ۱۶۰۰×۹۰۰) بهتر است. عکس قبلی جایگزین می‌شود.'), file, h('label', {}, 'توضیح عکس'), alt,
    h('button', { class: 'btn primary', onClick: async () => { const f = file.files[0]; if (!f) return toast('عکس را انتخاب کنید', { seconds: 3 }); try { const r = await api('POST', `/api/item/${type}/${code}/cover?alt=${encodeURIComponent(alt.value)}`, undefined, { raw: f }); saved(r); await reload(); } catch (e) { errToast(e); } } }, 'بارگذاری تصویر')));
}

function text(d, { body, reload, saved, type, code }) {
  const area = h('textarea', { rows: 24, dir: 'rtl', style: 'width:100%;line-height:1.9' }); area.value = d.bodyText;
  body.append(h('div', { class: 'card col' }, h('h3', {}, 'متن صفحه'), h('p', { class: 'hint' }, '## یعنی تیتر، - یعنی مورد فهرست. پیش از ترک برگه ذخیره کنید.'), area,
    h('button', { class: 'btn primary', onClick: async () => { try { const r = await api('PUT', `/api/item/${type}/${code}/body`, { body: area.value, base: d.bodyText }); saved(r); await reload(); } catch (e) { errToast(e); } } }, 'ذخیره‌ی متن')));
}

function faq(d, { body, reload, saved, type, code }) {
  const list = h('div', { class: 'col' });
  const add = (x = {}) => { const q = h('input', { type: 'text', value: x.q ?? '', placeholder: 'پرسش' }), a = h('textarea', { rows: 3, placeholder: 'پاسخ' }); a.value = x.a ?? '';
    const card = h('div', { class: 'card col faq' }, q, a, h('button', { class: 'btn sm danger', onClick: () => card.remove() }, 'حذف این پرسش')); list.append(card); };
  d.faq.forEach(add);
  body.append(list, h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => add() }, '➕ پرسش تازه'),
    h('button', { class: 'btn primary', onClick: async () => { try { const r = await api('PUT', `/api/item/${type}/${code}/faq`, { faq: [...list.children].map((c) => ({ q: c.querySelector('input').value, a: c.querySelector('textarea').value })) }); saved(r); await reload(); } catch (e) { errToast(e); } } }, 'ذخیره‌ی پرسش‌ها')));
}
