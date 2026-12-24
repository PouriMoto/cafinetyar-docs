import { icon } from './icons.js';
import { h, clear, api, toast, errToast, modal, confirmBox, siteUrl, qBadge, toneBadge, fa, when, fmtSize, copy } from './lib.js';
import { annotator } from './annotate.js';
import { state, loadItems, undo } from './app.js';
import { runJobUI } from './ops.js';
import { aiDialog, linkButton, aiParts } from './studio.js';

const TABS = [['overview', 'نمای کلی'], ['edit', 'ویرایش صفحه'], ['steps', 'مراحل و عکس'], ['video', 'فیلم'], ['attach', 'پیوست‌ها'], ['review', 'بازبینی'], ['history', 'تاریخچه']];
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
  const tab = ['fields', 'text', 'faq', 'cover'].includes(tabIn) ? 'edit' : TABS.some((t) => t[0] === tabIn) ? tabIn : 'overview';
  const tabs = type === 'guides' ? TABS : TABS.filter((t) => t[0] !== 'review');
  const body = h('div');
  const reload = async () => { d = await api('GET', `/api/item/${encodeURIComponent(type)}/${encodeURIComponent(code)}`); await loadItems(); paint(); };
  const saved = (r, label = 'ذخیره شد ✓') => { toast(label, { kind: 'okk', seconds: 5, action: r?.snapshotId ? { label: 'بازگردانی', run: () => undo(r.snapshotId) } : null }); };

  const paint = () => {
    clear(body);
    ({ overview, edit, steps, video, attach, review, history }[tab])(d, { body, reload, saved, type, code, ctx });
  };
  view.append(
    h('div', { class: 'row' }, h('a', { class: 'btn sm ghost', href: `#/items/${type}` }, '→ برگشت به فهرست'), h('span', { class: 'grow' }), d.flags.changed ? h('span', { class: 'badge warn' }, 'این فایل بیرون از داشبورد تغییر کرده بود') : null),
    h('h1', {}, h('span', { class: 'kbd' }, d.code), ' ', d.title),
    h('div', { class: 'actions' }, h('button', { class: 'btn good', onClick: () => aiDialog({ type, code, title: d.title, category: d.category, onResult: reload }) }, '✨ غنی‌سازی / بازنویسی با هوش مصنوعی'),
      h('button', { class: 'btn', onClick: () => fullCheck(d, { type, code, reload, saved }) }, '🔎 بررسی کامل')),
    h('div', { class: 'row' }, qBadge(d.quality), type === 'guides' ? toneBadge(d.tone) : null, d.priority ? h('span', { class: 'badge gray' }, `اولویت ${d.priority}`) : null, d.errors.map((e) => h('span', { class: 'badge bad' }, e))),
    h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([k, l]) => h('button', { role: 'tab', class: k === tab ? 'on' : '', onClick: () => (location.hash = `#/item/${type}/${code}/${k}`) }, icon(k), l))), body);
  paint();
}

// ---------- بررسی کامل: اطلاعات بالای فایل و متن ----------
function fullCheck(d, { type, code, reload, saved }) {
  const field = (k) => String(d.fields.find((f) => f.key === k)?.value ?? '').trim();
  const faqInBody = /^#{2,4}\s.*((پرسش|سؤال|سوال).*(متداول|پرتکرار|رایج)|FAQ)/m.test(d.bodyText);
  const all = [['عنوان', d.title], ['توضیح کوتاه', d.description], ['پاسخ کوتاه', d.quickAnswer], ...d.faq.map((x, i) => [`پرسش ${fa(i + 1)}`, `${x.q} ${x.a}`]), ...d.bodyText.split('\n').map((l) => ['متن', l])];
  const op = all.filter(([, t]) => OPERATOR.test(String(t ?? '').replace(/کافی[\u200c ]?نت[\u200c ]?یار/g, '')));
  const checks = [
    ['عنوان تگ سئو', field('seoTitle') !== ''], ['توضیح کوتاه', !!d.description], ['پاسخ کوتاه بالای صفحه', !!d.quickAnswer],
    [`پرسش متداول (${fa(d.faq.length)} از دست‌کم ۳)`, d.faq.length >= 3], ['آدرس سامانه‌ی رسمی', !!d.official],
    ['پرسش‌ها داخل متن تکرار نشده‌اند', !faqInBody], [`خط خطاب به اپراتور: ${fa(op.length)}`, !op.length], ['فایل بدون خطا خوانده می‌شود', !d.errors.length],
  ];
  modal('🔎 بررسی کامل', (box, close) => box.append(...[
    h('div', { class: 'col' }, checks.map(([t, ok]) => h('div', { class: 'row' }, h('span', {}, ok ? '✅' : '❌'), h('span', {}, t)))),
    op.length ? h('details', {}, h('summary', {}, 'دیدن خط‌های اپراتوری'), ...op.map(([where, t]) => h('div', { class: 'card small' }, h('b', {}, `${where}: `), t))) : null,
    h('div', { class: 'actions' },
      faqInBody ? h('button', { class: 'btn primary', onClick: async () => { try { const r = await api('POST', `/api/item/${type}/${code}/faq-from-body`, {}); close(); saved(r, 'پرسش‌ها از متن جدا شدند'); await reload(); } catch (e) { errToast(e); } } }, 'انتقال پرسش‌ها از متن') : null,
      h('button', { class: 'btn good', onClick: () => { close(); aiParts({ type, code, title: d.title, category: d.category, mode: 'audit', onResult: reload }); } }, '✨ بررسی کل فایل با AI'))].filter(Boolean)));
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
  const next = !g ? null : d.quality === 'draft' ? [d.tone === 'pending' ? 'بازبینی: اول اصلاح متن' : 'بازبینی متن', `#/item/${type}/${d.code}/review`]
    : d.quality === 'verified-text' ? ['تأیید تصویر', `#/item/${type}/${d.code}/review`] : ['🎉 این راهنما کامل است', null];
  return body.append(
    h('div', { class: 'card col' }, h('h3', {}, 'وضعیت'), gates.map(([t, ok, note]) => h('div', { class: 'row' }, h('span', {}, ok ? '✅' : '⬜'), h('span', {}, t), note ? h('span', { class: 'muted small' }, `— ${note}`) : null)),
      next ? (next[1] ? h('a', { class: 'btn primary', href: next[1] }, next[0]) : h('div', { class: 'banner ok' }, next[0])) : null),
    h('div', { class: 'card col' }, h('h3', {}, 'پیش‌نمایش در سایت'), h('button', { class: 'btn', onClick: async () => {
      let svc = (await api('GET', '/api/commands')).running[0];
      if (!svc) { toast('پیش‌نمایش روشن می‌شود…', { seconds: 3 }); await runJobUI({ script: 'dev', label: 'پیش‌نمایش زنده', quiet: true }); await new Promise((r) => setTimeout(r, 6000)); svc = (await api('GET', '/api/commands')).running[0]; }
      if (!svc?.url) return toast('هنوز آماده نیست؛ چند ثانیه‌ی دیگر دوباره بزنید.', { seconds: 5 });
      const page = type === 'guides' ? `guides/${d.category}/${d.code.toLowerCase()}/` : '';
      const full = (u) => u.replace(/\/?$/, '/') + page;
      if (!['localhost', '127.0.0.1'].includes(location.hostname) && !svc.lanUrls?.length) return toast('پیش‌نمایش فقط برای خود کامپیوتر روشن شده. در «کارها» آن را خاموش و دوباره روشن کنید.', { seconds: 7 });
      modal('پیش‌نمایش صفحه', (box) => box.append(h('a', { class: 'btn primary', href: full(siteUrl(svc.url)), target: '_blank', rel: 'noopener' }, 'باز کردن روی همین دستگاه'),
        svc.lanUrls?.length ? h('div', { class: 'col' }, h('p', { class: 'muted small' }, 'آدرس برای موبایل (همان Wi-Fi):'), svc.lanUrls.map((u) => h('div', { class: 'kbd', dir: 'ltr' }, full(u)))) : h('p', { class: 'hint' }, 'برای موبایل: در تنظیمات «باز شدن با موبایل» را روشن کنید و پیش‌نمایش را دوباره روشن کنید.')));
    } }, '🌐 باز کردن صفحه در پیش‌نمایش')),
    h('p', { class: 'muted small' }, `فایل: ${d.file}`));
}

// ---------- ویرایش یکجا ----------
// هر بخش بعد از ذخیره فقط خودش تازه می‌شود تا نوشته‌های ذخیره‌نشده‌ی بخش‌های دیگر پاک نشود.
function edit(d, ctx) {
  const { type, code } = ctx;
  for (const [key, title, render] of [['fields', 'اطلاعات صفحه', fields], ['text', 'متن صفحه', text], ['faq', 'پرسش‌ها', faq], ['cover', 'تصویر شاخص', cover], ['tools', 'ابزارهای این صفحه', toolsPick], ['forms', 'فرم‌ها و تعهدنامه‌ها', forms]]) {
    const box = h('div', { class: 'col' });
    const paint = (data) => { clear(box); render(data, { ...ctx, body: box, reload: async () => { paint(await api('GET', `/api/item/${encodeURIComponent(type)}/${encodeURIComponent(code)}`)); await loadItems(); } }); };
    paint(d);
    const openKey = `edit-open:${key}`;
    ctx.body.append(h('details', { class: 'card', open: (sessionStorage.getItem(openKey) ?? (key === 'fields' ? '1' : '0')) === '1', onToggle: (e) => sessionStorage.setItem(openKey, e.target.open ? '1' : '0') }, h('summary', {}, title), box));
  }
}

// ---------- ابزارها ----------
function toolsPick(d, { body, type, code }) {
  const boxes = d.allTools.map((t) => [t.slug, h('input', { type: 'checkbox', checked: d.tools.includes(t.slug) }), t.title]);
  body.append(...boxes.map(([, input, title]) => h('label', {}, input, ' ' + title)),
    h('button', { class: 'btn', onClick: async () => {
      try { await api('PUT', `/api/item/${encodeURIComponent(type)}/${encodeURIComponent(code)}/tools`, { tools: boxes.filter((b) => b[1].checked).map((b) => b[0]) }); toast('ذخیره شد', { seconds: 2 }); } catch (e) { errToast(e); }
    } }, 'ذخیره‌ی ابزارها'));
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
  const portalBox = h('fieldset', { class: 'card col' }, h('legend', {}, '🌐 سامانه‌ای که کار در آن انجام می‌شود'));
  for (const f of d.fields) {
    let el;
    if (f.kind === 'b') el = h('input', { type: 'checkbox', checked: !!f.value });
    else if (f.options) el = h('select', {}, f.options.map((o) => h('option', { value: o.value, selected: o.value === f.value }, o.label)));
    else if (['quickAnswer', 'description'].includes(f.key)) el = h('textarea', { value: f.value ?? '', maxlength: f.key === 'quickAnswer' ? 400 : 600 });
    else el = h('input', { type: 'text', placeholder: f.key === 'official' ? 'مثلاً my.tax.gov.ir' : null, value: f.value ?? '', dir: f.key === 'official' ? 'ltr' : null });
    el.id = `f_${f.key}`; inputs[f.key] = el;
    (['portal', 'official'].includes(f.key) ? portalBox : form).append(f.kind === 'b' ? h('div', { class: 'row' }, el, h('label', { for: el.id, style: 'margin:0' }, f.label)) : h('div', {}, h('label', { for: el.id }, f.label), el, f.key === 'quickAnswer' ? h('p', { class: 'hint' }, 'یک تا سه جمله‌ی مستقیم؛ همان پاسخی که بالای صفحه و در گوگل دیده می‌شود.') : null));
  }
  if (portalBox.children.length > 1) form.prepend(portalBox);
  form.prepend(h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn good', onClick: () => aiParts({ type, code, title: d.title, category: d.category, mode: 'meta', onResult: reload }) }, '✨ پیشنهاد عنوان سئو، توضیح و پاسخ کوتاه با AI')));
  form.append(h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'submit' }, 'ذخیره'), h('span', { class: 'muted small' }, 'پیش از هر ذخیره نسخه‌ی پشتیبان گرفته می‌شود و ۵ ثانیه فرصت بازگردانی دارید.')));
  body.append(form);
}

// ---------- مراحل و عکس ----------
function steps(d, { body, reload, saved, type, code }) {
  const addBtn = h('button', { class: 'btn primary', onClick: async () => { try { saved(await api('POST', `/api/item/${type}/${code}/step-add`, {}), 'مرحله‌ی تازه اضافه شد؛ متنش را بنویسید'); try { sessionStorage.setItem(`open:draft:${type}:${code}`, d.steps.length + 1); } catch {} await reload(); } catch (e) { errToast(e); } } }, '➕ مرحله‌ی تازه');
  if (!d.steps.length) return body.append(h('div', { class: 'empty' }, 'هنوز مرحله‌ای ندارد.'), addBtn);
  const draftsN = d.drafts.length;
  const key = `draft:${type}:${code}`;
  let draft = {}; try { draft = JSON.parse(sessionStorage.getItem(key)) ?? {}; } catch {}
  const hintState = new Map(d.steps.map((s) => [s.n, { type: s.hint?.type ?? '', text: s.hint?.text ?? '', alt: s.alt ?? '', ...draft[s.n] }]));
  const keep = () => { try { sessionStorage.setItem(key, JSON.stringify(Object.fromEntries(hintState))); } catch {} };
  body.append(h('div', { class: 'actions' }, h('a', { class: 'btn good', href: `#/capture/${code}` }, '🎥 ضبط تصویر از صفحه‌نمایش (فیلم یا انجام واقعی کار)')), h('div', { class: 'banner info' }, 'برای هر مرحله عکس بگذارید (آپلود، چسباندن، لینک یا از عکس‌های خودکار/فیلم). حتماً اطلاعات شخصی را تار کنید.'));
  if (draftsN) body.append(h('div', { class: 'banner ok' }, `📥 ${fa(draftsN)} عکس پیش‌نویس (از عکس خودکار یا فیلم) آماده‌ی انتخاب است؛ در پنجره‌ی هر مرحله «از پیش‌نویس‌ها» را بزنید.`));
  for (const s of d.steps) {
    const hs = hintState.get(s.n);
    const pic = h('div', { class: 'pic', tabindex: 0, role: 'button', 'aria-label': `عکس مرحله ${s.n}`, onClick: () => imageDialog(d, s, { reload, saved, type, code }), onKeydown: (e) => { if (e.key === 'Enter') imageDialog(d, s, { reload, saved, type, code }); } },
      s.preview ? h('img', { src: s.preview, alt: s.alt }) : s.imageUrl ? h('img', { src: s.imageUrl, alt: s.alt, referrerpolicy: 'no-referrer' }) : h('span', {}, '➕ افزودن عکس'));
    const sel = h('select', { 'aria-label': 'نوع نکته', onChange: (e) => { hs.type = e.target.value; keep(); } }, h('option', { value: '' }, 'بدون نکته'), h('option', { value: 'tip', selected: hs.type === 'tip' }, '💡 نکته'), h('option', { value: 'danger', selected: hs.type === 'danger' }, '⚠️ هشدار'));
    const post = async (act, data) => {
      try { keep(); const r = await api('POST', `/api/item/${type}/${code}/step-${act}`, data); 
        if (act === 'move') { const o = d.steps.map((x) => x.n); o.splice(data.to - 1, 0, ...o.splice(data.from - 1, 1)); try { sessionStorage.setItem(key, JSON.stringify(Object.fromEntries(o.map((old, i) => [i + 1, hintState.get(old)])))); } catch {} }
        saved(r); await reload(); } catch (e) { errToast(e); }
    };
    const move = (to) => { if (to >= 1 && to <= d.steps.length && to !== s.n) post('move', { from: s.n, to }); };
    const handle = h('span', { class: 'drag', title: 'بکشید تا جابه‌جا شود', onPointerdown: (e) => { e.preventDefault(); e.target.closest('.drag').setPointerCapture(e.pointerId); }, onPointerup: (e) => { const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('.stepc'); if (t) move(Number(t.dataset.n)); }, onClick: (e) => e.preventDefault() }, '☰');
    const txt = h('textarea', { rows: 3, 'aria-label': 'متن مرحله' }); txt.value = s.raw;
    const openKey = `open:${key}`;
    body.append(h('details', { class: 'card stepc', 'data-n': s.n, open: sessionStorage.getItem(openKey) === String(s.n), onToggle: (e) => { if (e.target.open) sessionStorage.setItem(openKey, s.n); } },
      h('summary', {}, handle, h('span', { class: 'num' }, fa(s.n)), s.preview || s.imageUrl ? h('img', { src: s.preview || s.imageUrl, alt: '', referrerpolicy: 'no-referrer' }) : null, h('span', { class: 'grow' }, s.text || '(متن مرحله خوانده نشد)')),
      h('div', { class: 'stepbody' }, pic, h('div', { class: 'col' }, txt,
        h('div', { class: 'row' }, h('button', { class: 'btn sm', onClick: () => post('text', { n: s.n, text: txt.value }) }, '💾 ذخیره‌ی متن مرحله'), linkButton(txt)),
        sel, h('input', { type: 'text', placeholder: 'متن نکته یا هشدار…', value: hs.text, onInput: (e) => { hs.text = e.target.value; keep(); } }),
        s.image || s.imageUrl ? h('input', { type: 'text', 'aria-label': 'متن جایگزین عکس', placeholder: 'متن جایگزین عکس', value: hs.alt, onInput: (e) => { hs.alt = e.target.value; keep(); } }) : null)),
      h('div', { class: 'row' }, h('button', { class: 'btn sm', onClick: () => move(s.n - 1) }, '↑ بالاتر'), h('button', { class: 'btn sm', onClick: () => move(s.n + 1) }, '↓ پایین‌تر'),
        h('button', { class: 'btn sm primary', onClick: () => imageDialog(d, s, { reload, saved, type, code }) }, s.image || s.imageUrl ? '🖼️ تعویض عکس' : '🖼️ افزودن عکس'),
        s.image || s.imageUrl ? h('button', { class: 'btn sm danger', onClick: async () => { if (!await confirmBox('حذف عکس', `عکس مرحله ${fa(s.n)} از راهنما برداشته شود؟ (فایل در نسخه‌ی پشتیبان می‌ماند)`, 'حذف', true)) return; await saveSteps(d, hintState, { remove: s.n }, { reload, saved, type, code }); } }, 'حذف عکس') : null,
        h('button', { class: 'btn sm danger', onClick: async () => { if (!await confirmBox('حذف مرحله', `مرحله‌ی ${fa(s.n)} با متن، نکته و عکسش حذف شود؟`, 'حذف مرحله', true)) return; try { sessionStorage.removeItem(key); } catch {} await post('delete', { n: s.n }); } }, '🗑 حذف مرحله'))));
  }
  body.append(addBtn);
  body.append(h('div', { class: 'row savebar' }, h('button', { class: 'btn good', onClick: () => saveSteps(d, hintState, {}, { reload, saved, type, code }) }, '💾 ذخیره‌ی نکته‌ها و متن‌های جایگزین')));
}
async function saveSteps(d, hintState, { remove }, { reload, saved, type, code }) {
  const list = d.steps.map((s) => {
    const hs = hintState.get(s.n);
    const o = { n: s.n, image: s.n === remove ? null : s.image, imageUrl: s.n === remove ? null : s.imageUrl, alt: hs.alt || s.alt };
    if (hs.text.trim()) o.hint = { type: hs.type || 'tip', text: hs.text.trim() };
    return o;
  });
  try { const r = await api('PUT', `/api/item/${type}/${code}/steps`, { steps: list }); saved(r); try { sessionStorage.removeItem(`draft:${type}:${code}`); } catch {} await reload(); } catch (e) { errToast(e); }
}

// ---------- پنجره‌ی عکس ----------
function imageDialog(d, step, { reload, saved, type, code }, startTab) {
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
    // تار، کادر، فلش و شماره
    const ann = annotator(img, canvas, S.rects, { enabled: () => S.mode !== 'keep' });
    const redraw = ann.redraw;
    const show = (src) => { S.src = src; S.rects.length = 0; img.onload = () => { stage.hidden = false; redraw(); refresh(); }; img.src = src; };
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
    const thumbs = h('div', { class: 'thumbs' }, d.drafts.map((x) => h('img', { src: x.preview, alt: x.file, title: `${x.kind === 'shots' ? 'عکس خودکار' : 'از فیلم'} · ${x.file}`, onClick: (e) => { thumbs.querySelectorAll('img').forEach((i) => i.classList.remove('sel')); e.target.classList.add('sel'); S.draft = x.rel; S.file = null; S.link = null; S.mode = 'download'; ownRow.hidden = true; show(x.preview); setTimeout(() => stage.scrollIntoView({ block: 'nearest' }), 150); } })));
    const panes = { upload: h('div', { class: 'col' }, drop), link: h('div', { class: 'col' }, h('label', {}, 'آدرس عکس'), url, modeSel, probe, h('p', { class: 'hint' }, 'اگر عکس را در مخزن یا سرور دیگری گذاشته‌اید، لینک مستقیم آن را بدهید.')), draft: h('div', { class: 'col' }, d.drafts.length ? thumbs : h('p', { class: 'muted' }, 'هنوز عکس پیش‌نویسی نیست. از «عکس خودکار» یا بخش «فیلم» بسازید.')) };
    const src = screenPane((f) => { take(f); stage.scrollIntoView({ block: 'nearest' }); });
    panes.screen = src.el;
    const tabBar = h('div', { class: 'tabs' }); const paneBox = h('div');
    const sw = (k) => { S.tab = k; clear(paneBox); paneBox.append(panes[k]); tabBar.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.k === k)); };
    for (const [k, l] of [['upload', '⬆️ آپلود / چسباندن'], ['link', '🔗 از لینک'], ['screen', '✂️ دستی از صفحه یا فیلم'], ['draft', `📥 از پیش‌نویس‌ها (${fa(d.drafts.length)})`]]) tabBar.append(h('button', { 'data-k': k, onClick: () => sw(k) }, l));
    saveBtn.addEventListener('click', async () => {
      err.textContent = ''; saveBtn.disabled = true; const blur = JSON.stringify(S.rects);
      try {
        let r;
        const base = `/api/item/${type}/${code}`;
        if (S.file) r = await api('POST', `${base}/step-image?n=${step.n}&alt=${encodeURIComponent(alt.value.trim())}&blur=${encodeURIComponent(blur)}`, undefined, { raw: S.file });
        else if (S.link) r = await api('POST', `${base}/step-image-link`, { n: step.n, url: S.link, alt: alt.value.trim(), mode: S.mode, blur: S.rects });
        else if (S.draft) r = await api('POST', `${base}/step-image-draft`, { n: step.n, rel: S.draft, alt: alt.value.trim(), blur: S.rects });
        close(); saved(r, `عکس مرحله ${fa(step.n)} ذخیره شد ✓`); await reload();
      } catch (e2) { err.textContent = e2.message; refresh(); }
    });
    const closeAll = () => { src.stop(); document.removeEventListener('paste', onPaste); };
    box.querySelector('button[aria-label="بستن"]').addEventListener('click', closeAll); saveBtn.addEventListener('click', closeAll);
    box.append(tabBar, paneBox, ownRow, stage,
      ann.toolbar,
      h('label', {}, 'متن جایگزین (برای کسی که عکس را نمی‌بیند)'), alt,
      h('div', { class: 'row', style: 'margin-top:.6rem' }, privacy, h('label', { for: 'pv', style: 'margin:0' }, 'کد ملی، موبایل، رمز و کد پیامک در عکس نیست یا تار شده است')),
      err, h('div', { class: 'row', style: 'margin-top:.8rem' }, saveBtn));
    sw(startTab ?? (d.drafts.length ? 'draft' : 'upload'));
  });
}

// ---------- فیلم ----------
function video(d, { body, reload, saved, type, code }) {
  const v = d.video ?? {};
  const today = new Date().toISOString().slice(0, 10);
  const f = { provider: h('select', {}, h('option', { value: 'aparat', selected: v.provider !== 'mp4' }, 'آپارات'), h('option', { value: 'mp4', selected: v.provider === 'mp4' }, 'فایل mp4')), id: h('input', { type: 'text', value: v.id ?? '', dir: 'ltr', placeholder: 'مثلاً Ps93B' }), src: h('input', { type: 'text', value: v.src ?? '', dir: 'ltr', placeholder: '/videos/TAX-011.mp4' }), title: h('input', { type: 'text', value: v.title ?? '' }), description: h('textarea', { rows: 3, maxlength: 400, value: v.description ?? '' }), duration: h('input', { type: 'text', value: v.duration ?? '', dir: 'ltr', placeholder: 'PT2M30S' }), uploaded: h('input', { type: 'text', value: v.uploaded ?? today, dir: 'ltr' }) };
  if (type === 'guides') body.append(h('div', { class: 'card col' }, h('h3', {}, 'عکس مرحله‌ها'), h('p', { class: 'hint' }, 'فیلم را پخش کنید یا کار را واقعی انجام دهید و از صفحه عکس بگیرید.'),
    h('div', { class: 'actions' }, h('a', { class: 'btn good', href: `#/capture/${code}` }, '🎥 ضبط تصویر از صفحه‌نمایش (فیلم یا انجام واقعی کار)'))));
  body.append(h('div', { class: 'card col' }, h('h3', {}, 'ویدیوی بالای راهنما'),
    h('label', {}, 'منبع'), f.provider, h('label', {}, 'شناسه‌ی آپارات (بخش آخر آدرس aparat.com/v/…)'), f.id, h('label', {}, 'یا آدرس فایل mp4'), f.src, h('label', {}, 'عنوان ویدیو'), f.title, h('label', {}, 'توضیح فیلم (اختیاری)'), f.description,
    h('div', { class: 'row' }, h('div', {}, h('label', {}, 'مدت (اختیاری)'), f.duration), h('div', {}, h('label', {}, 'تاریخ بارگذاری (میلادی)'), f.uploaded)),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onClick: async () => { try { const r = await api('PUT', `/api/item/${type}/${code}/video`, { video: { provider: f.provider.value, id: f.id.value.trim(), src: f.src.value.trim(), title: f.title.value.trim(), description: f.description.value.trim() || undefined, duration: f.duration.value.trim() || undefined, uploaded: f.uploaded.value.trim() } }); saved(r); await reload(); } catch (e) { errToast(e); } } }, 'ذخیره‌ی ویدیو'),
      d.video ? h('button', { class: 'btn danger', onClick: async () => { if (!await confirmBox('برداشتن ویدیو', 'ویدیو از بالای راهنما برداشته شود؟', 'بردار', true)) return; const r = await api('PUT', `/api/item/${type}/${code}/video`, { video: null }); saved(r); await reload(); } }, 'برداشتن ویدیو') : null)));
  // فیلم MP4 از کامپیوتر برای خود سایت
  const mp4 = h('input', { type: 'file', accept: 'video/mp4', 'aria-label': 'فایل MP4' });
  body.append(h('div', { class: 'card col' }, h('h3', {}, 'گذاشتن فایل MP4 روی سایت'), h('p', { class: 'hint' }, 'حداکثر ۵۰ مگابایت. بعد از بارگذاری، «ذخیره‌ی ویدیو» را بزنید. فیلم بلند را در آپارات بگذارید.'), mp4,
    h('button', { class: 'btn', onClick: async () => { const file = mp4.files[0]; if (!file) return toast('اول فایل را انتخاب کنید', { seconds: 3 }); if (file.size > 50 * 1024 * 1024) return toast('حجم بیش از ۵۰ مگابایت است', { kind: 'err', seconds: 5 }); try { const r = await api('POST', `/api/item/${type}/${code}/video-public`, undefined, { raw: file }); f.provider.value = 'mp4'; f.src.value = r.src; if (!f.title.value) f.title.value = `ویدیوی راهنما: ${d.title}`.slice(0, 200); saved(r, 'فیلم بارگذاری شد؛ حالا «ذخیره‌ی ویدیو» را بزنید'); } catch (e) { errToast(e); } } }, 'بارگذاری MP4')));
  // لینک کامل آپارات → شناسه
  const fromLink = () => { const m = /aparat\.com\/v\/([A-Za-z0-9]+)/.exec(f.id.value); if (m) { f.id.value = m[1]; f.provider.value = 'aparat'; } };
  f.id.addEventListener('input', fromLink);
  // لینک‌های مرجع
  const rows = h('div', { class: 'col' });
  const addLink = (x = {}) => { const u = h('input', { type: 'url', dir: 'ltr', value: x.url ?? '', placeholder: 'https://…' }), note = h('input', { type: 'text', value: x.note ?? '', placeholder: 'توضیح' }); const row = h('div', { class: 'row linkrow' }, u, note, x.url ? h('a', { class: 'btn sm', href: x.url, target: '_blank', rel: 'noopener' }, 'باز کردن') : null, h('button', { class: 'btn sm danger', onClick: () => row.remove() }, 'حذف')); rows.append(row); };
  const saveLinks = h('button', { class: 'btn primary', disabled: true, onClick: async () => { try { await api('PUT', `/api/item/${type}/${code}/links`, { links: [...rows.children].map((r) => { const [u, n] = r.querySelectorAll('input'); return { url: u.value, note: n.value }; }) }); toast('لینک‌ها ذخیره شد ✓', { kind: 'okk', seconds: 3 }); } catch (e) { errToast(e); } } }, 'ذخیره‌ی لینک‌ها');
  api('GET', `/api/item/${type}/${code}/links`).then((r) => { r.links.forEach(addLink); saveLinks.disabled = false; }).catch(errToast);
  body.append(h('div', { class: 'card col' }, h('h3', {}, 'لینک‌های مرجع (فقط برای خودتان)'), rows, h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => addLink() }, 'لینک تازه'), saveLinks)));
}

// ---------- پیوست‌ها ----------
function attach(d, { body, reload, saved, type, code }) {
  const kinds = { checklist: 'چک‌لیست', pledge: 'تعهدنامه', form: 'فرم', other: 'سایر' };
  const file = h('input', { type: 'file', accept: '.txt,.md,.docx,.pdf', multiple: true }), title = h('input', { type: 'text', placeholder: 'مثلاً «تعهدنامه‌ی محضری»' }), kind = h('select', {}, Object.entries(kinds).map(([k, v]) => h('option', { value: k }, v))), dl = h('input', { type: 'checkbox', checked: true, id: 'dl' });
  const desc = h('textarea', { rows: 3, maxlength: 400, placeholder: 'مثلاً «این فرم را چاپ و امضا کنید»' });
  body.append(h('div', { class: 'banner info' }, 'پیوست‌ها (تعهدنامه، چک‌لیست، فرم) ذخیره می‌شوند؛ فایل‌هایی که دانلودشان مجاز است پایین صفحه‌ی راهنما نمایش داده می‌شوند.'),
    h('div', { class: 'card col' }, h('h3', {}, 'افزودن پیوست'), h('label', {}, 'فایل‌ها (چندتایی هم می‌شود؛ txt، md، docx، pdf؛ هرکدام تا ۲۰ مگابایت؛ عنوان فقط برای انتخاب تکی)'), file, h('label', {}, 'عنوان'), title, h('label', {}, 'توضیح فایل (زیر عنوان در سایت دیده می‌شود)'), desc, h('label', {}, 'نوع'), kind,
      h('div', { class: 'row' }, dl, h('label', { for: 'dl', style: 'margin:0' }, 'بازدیدکننده بتواند دانلود کند')),
      h('button', { class: 'btn primary', onClick: async () => { const list = [...file.files]; if (!list.length) return toast('فایل را انتخاب کنید', { seconds: 3 }); try { for (const f of list) { const r = await api('POST', `/api/item/${type}/${code}/attachment?name=${encodeURIComponent(f.name)}&title=${encodeURIComponent(list.length === 1 ? title.value : '')}&kind=${kind.value}&downloadable=${dl.checked ? 1 : 0}&description=${encodeURIComponent(list.length === 1 ? desc.value : '')}`, undefined, { raw: f }); saved(r, `${f.name} ذخیره شد ✓`); } } catch (e) { errToast(e); } await reload(); } }, 'بارگذاری')),
    d.attachments.length ? h('div', { class: 'col' }, d.attachments.map((a) => {
      const t = h('input', { type: 'text', value: a.title, 'aria-label': 'عنوان فایل' }), ds = h('textarea', { rows: 2, maxlength: 400, placeholder: 'توضیح فایل', 'aria-label': 'توضیح فایل' }), on = h('input', { type: 'checkbox', checked: a.downloadable !== false, id: `dl_${a.file}` });
      ds.value = a.description ?? '';
      return h('div', { class: 'card col' }, h('div', { class: 'row' }, h('span', { class: 'badge' }, kinds[a.kind] ?? a.kind), h('span', { class: 'muted small grow', dir: 'ltr' }, `${a.file} · ${fmtSize(a.size)}`)), t, ds,
        h('div', { class: 'row' }, on, h('label', { for: `dl_${a.file}`, style: 'margin:0' }, 'در سایت برای دانلود نمایش داده شود')),
        h('div', { class: 'actions' }, h('button', { class: 'btn primary', onClick: async () => { try { const r = await api('PUT', `/api/item/${type}/${code}/attachment`, { file: a.file, title: t.value, description: ds.value, downloadable: on.checked }); saved(r); await reload(); } catch (e) { errToast(e); } } }, 'ذخیره'),
          h('a', { class: 'btn', href: a.url, target: '_blank', rel: 'noopener' }, 'باز کردن'),
          h('button', { class: 'btn danger', onClick: async () => { if (!await confirmBox('حذف پیوست', `«${a.title}» حذف شود؟`, 'حذف', true)) return; const r = await api('DELETE', `/api/item/${type}/${code}/attachment?file=${encodeURIComponent(a.file)}`); saved(r); await reload(); } }, 'حذف')));
    })) : h('div', { class: 'empty' }, 'هنوز پیوستی ندارد.'));
}

// ---------- بازبینی ----------
// سه مرحله: ۱) متن ← 🟡  ۲) تصویر ← 🟢  ۳) پایان و رفتن به راهنمای بعد
const IMAGE_STEPS = [
  'هر عکس مربوط به همان مرحله است و با صفحه‌ی فعلی سامانه می‌خواند.',
  'نام، کد ملی، موبایل، رمز و کد پیامک در هیچ عکسی خوانده نمی‌شود.',
  'عکس‌ها واضح و خوانا هستند؛ مرحله‌های بدون عکس نیازی به عکس ندارند.',
];
const OPERATOR = /اپراتور کافینت|از مشتری بپرس|مشتری|هزینه خدمت کافینت|تعرفه داخلی|کافینت/;

function review(d, { body, reload, saved, type, code }) {
  const hasImg = (s) => s.image || s.imageUrl;
  const withImg = d.steps.filter(hasImg).length;
  const textDone = d.quality !== 'draft', allDone = d.quality === 'verified-visual';

  const setQuality = async (value, label) => {
    try { const r = await api('PUT', `/api/item/${type}/${code}/quality`, { value }); saved(r, `وضعیت: ${label}`); await reload(); await loadItems(); } catch (e) { errToast(e); }
  };
  // یک مرحله‌ی تأیید: چک‌لیست + دکمه + دلیل غیرفعال بودن دکمه
  const stage = (key, list, label, cls, value, blockers) => {
    let ticks = []; try { ticks = JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { /* */ }
    const why = h('p', { class: 'hint' });
    const btn = h('button', { class: `btn ${cls}`, id: `q_${value}`, onClick: () => setQuality(value, label) }, label);
    const upd = () => {
      const left = list.length - list.filter((_, i) => ticks.includes(i)).length;
      const reasons = [...blockers, ...(left ? [`${fa(left)} مورد هنوز تیک نخورده`] : [])];
      btn.disabled = reasons.length > 0; why.textContent = reasons.length ? `دکمه غیرفعال است: ${reasons.join(' · ')}` : 'آماده است؛ دکمه را بزنید.';
    };
    const boxes = list.map((t, i) => h('div', { class: 'row' }, h('input', { type: 'checkbox', id: `${key}_${i}`, checked: ticks.includes(i), onChange: (e) => { ticks = e.target.checked ? [...new Set([...ticks, i])] : ticks.filter((x) => x !== i); try { localStorage.setItem(key, JSON.stringify(ticks)); } catch { /* */ } upd(); } }), h('label', { for: `${key}_${i}`, class: 'grow', style: 'margin:0;font-weight:500' }, t)));
    upd();
    return [...boxes, h('div', { class: 'row', style: 'margin-top:.6rem' }, btn), why];
  };
  const card = (title, done, ...children) => h('div', { class: 'card col' }, h('h3', {}, `${done ? '✅ ' : ''}${title}`), children);

  // مرحله ۱: متن
  const opLines = d.tone === 'pending' ? d.bodyText.split('\n').filter((l) => OPERATOR.test(l.replace(/کافی[\u200c ]?نت[\u200c ]?یار/g, ''))) : [];
  // دلیل دقیق بسته‌بودن تأیید
  const why = d.tone === 'done' ? [] : d.tone !== 'pending' ? ['بررسی لحن اجرا نشد (در «کارها» دوباره بررسی کنید)'] : [
    ...(d.quickAnswer ? [] : ['«پاسخ کوتاه» خالی است']),
    ...(d.faq.length >= 3 ? [] : [`پرسش متداول ${fa(d.faq.length)} تاست؛ دست‌کم ۳ تا لازم است`]),
    ...(opLines.length ? [`${fa(opLines.length)} خط خطاب به اپراتور است`] : []),
  ];
  if (d.tone === 'pending' && !why.length) why.push('«روش ارائه» را در ویرایش صفحه انتخاب و ذخیره کنید');
  const fix = opLines.length ? h('div', { class: 'col' }, h('div', { class: 'banner' }, `${fa(opLines.length)} خط هنوز خطاب به اپراتور است (کلمه‌ی «مشتری» یا «کافینت»). آن‌ها را خطاب به خود کاربر بنویسید؛ بعد از ذخیره، تأیید باز می‌شود.`),
    opLines.map((l) => h('div', { class: 'card small' }, l)),
    h('a', { class: 'btn', href: `#/item/${type}/${code}/edit`, onClick: () => sessionStorage.setItem('edit-open:text', '1') }, 'ویرایش متن')) : null;
  const step1 = card('مرحله ۱ از ۳: تأیید متن', textDone,
    d.official ? h('div', { class: 'row' }, h('span', {}, 'سامانه‌ی رسمی:'), h('a', { class: 'btn', href: d.official, target: '_blank', rel: 'noopener', dir: 'ltr' }, `${d.official} ↗`)) : h('div', { class: 'banner info' }, 'آدرس رسمی سامانه در «اطلاعات صفحه» ثبت نشده.'),
    fix,
    textDone ? h('p', {}, 'متن تأیید شده است.') : stage(`cd_review_${code}`, REVIEW_STEPS, '🟡 تأیید متن', 'good', 'verified-text', why));

  // مرحله ۲: تصویر
  const gallery = d.steps.map((s) => h('div', { class: 'card col' }, h('b', {}, `مرحله ${fa(s.n)}`), h('span', { class: 'small' }, s.text),
    hasImg(s) ? h('img', { src: s.preview || s.imageUrl, alt: s.alt, referrerpolicy: 'no-referrer', style: 'max-width:100%;border-radius:8px' }) : h('span', { class: 'muted small' }, 'بدون عکس')));
  const step2 = card('مرحله ۲ از ۳: تأیید تصویر', allDone,
    !textDone ? h('p', { class: 'muted' }, 'بعد از تأیید متن باز می‌شود.') : [
      h('p', {}, `${fa(withImg)} از ${fa(d.steps.length)} مرحله عکس دارد.`), gallery,
      h('a', { class: 'btn', href: `#/item/${type}/${code}/steps` }, 'افزودن یا تعویض عکس'),
      allDone ? h('p', {}, 'تصویرها تأیید شده‌اند.') : stage(`cd_vreview_${code}`, IMAGE_STEPS, '🟢 تأیید تصویر', 'primary', 'verified-visual', [...(withImg ? [] : ['هیچ مرحله‌ای عکس ندارد']), ...why]),
    ]);

  // مرحله ۳: پایان
  const nextBtn = h('button', { class: 'btn primary', onClick: async () => {
    try {
      const { items } = await api('GET', '/api/items');
      const n = items.find((i) => i.type === 'guides' && i.code !== code && i.quality === 'draft' && i.tone === 'done');
      if (!n) return toast('راهنمای آماده‌ی بازبینی دیگری نیست', { seconds: 4 });
      location.hash = `#/item/guides/${n.code}/review`;
    } catch (e) { errToast(e); }
  } }, 'راهنمای بعدی ←');
  const step3 = card('مرحله ۳ از ۳: پایان', allDone,
    !textDone ? h('p', { class: 'muted' }, 'بعد از تأیید متن باز می‌شود.') : [
      h('div', { class: 'banner ok' }, allDone ? '🎉 این راهنما کامل شد (متن و تصویر).' : 'متن تأیید شده. می‌توانید تصویر را حالا یا بعداً تأیید کنید.'),
      h('p', { class: 'hint' }, 'تأیید فقط روی همین کامپیوتر ذخیره شده؛ برای رسیدن به سایت، از «ارسال» بفرستید.'),
      h('div', { class: 'row' }, nextBtn, h('a', { class: 'btn', href: '#/send' }, 'رفتن به ارسال'), h('button', { class: 'btn ghost', onClick: () => setQuality('draft', '🔴 پیش‌نویس') }, 'برگشت به پیش‌نویس')),
    ]);
  body.append(step1, step2, step3);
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
  if (type === 'guides') aiCover(body, { code, saved, reload });
}

function aiCover(body, { code, saved, reload }) {
  const prompt = h('textarea', { rows: 7, dir: 'auto', 'aria-label': 'دستور تصویر' }), out = h('div', { class: 'col' });
  api('GET', `/api/item/guides/${code}/cover-prompt`).then((r) => { prompt.value = r.prompt; }).catch(errToast);
  const make = h('button', { class: 'btn good' }, '🎨 ساخت تصویر با AI');
  make.onclick = async () => {
    make.disabled = true; clear(out).append(h('div', { class: 'row' }, h('span', { class: 'spin' }), 'در حال ساخت تصویر…'));
    try {
      const { b64 } = await api('POST', '/api/ai/image', { prompt: prompt.value });
      const blob = new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]);
      const alt = h('input', { type: 'text', placeholder: 'توضیح عکس' });
      clear(out).append(h('img', { src: `data:image/png;base64,${b64}`, alt: '', style: 'max-width:100%;border-radius:12px' }), alt,
        h('div', { class: 'actions' }, h('button', { class: 'btn primary', onClick: async () => { try { const r = await api('POST', `/api/item/guides/${code}/cover?alt=${encodeURIComponent(alt.value)}`, undefined, { raw: blob }); saved(r); await reload(); } catch (e) { errToast(e); } } }, 'گذاشتن به‌عنوان تصویر شاخص')));
    } catch (e) { clear(out); errToast(e); } finally { make.disabled = false; }
  };
  body.append(h('div', { class: 'card col' }, h('h3', {}, 'ساخت تصویر با هوش مصنوعی'), h('p', { class: 'hint' }, 'دستور از عنوان، متن و رنگ دسته ساخته شده و قابل ویرایش است. کلید را در «تنظیمات» بگذارید، یا دستور را کپی کنید و تصویر ساخته‌شده را بالا بارگذاری کنید.'), prompt,
    h('div', { class: 'actions' }, make, h('button', { class: 'btn', onClick: () => copy(prompt.value) }, '📋 کپی دستور')), out));
}

function text(d, { body, reload, saved, type, code }) {
  const area = h('textarea', { rows: 24, dir: 'rtl', style: 'width:100%;line-height:1.9' }); area.value = d.bodyText;
  body.append(h('div', { class: 'card col' }, h('h3', {}, 'متن صفحه'), h('p', { class: 'hint' }, '## یعنی تیتر، - یعنی مورد فهرست. پیش از ترک برگه ذخیره کنید.'), h('div', {}, linkButton(area)), area,
    h('button', { class: 'btn primary', onClick: async () => { try { const r = await api('PUT', `/api/item/${type}/${code}/body`, { body: area.value, base: d.bodyText }); saved(r); await reload(); } catch (e) { errToast(e); } } }, 'ذخیره‌ی متن')));
}

function faq(d, { body, reload, saved, type, code }) {
  const list = h('div', { class: 'col' });
  const add = (x = {}) => { const q = h('input', { type: 'text', value: x.q ?? '', placeholder: 'پرسش' }), a = h('textarea', { rows: 3, placeholder: 'پاسخ' }); a.value = x.a ?? '';
    const card = h('div', { class: 'card col faq' }, q, a, h('button', { class: 'btn sm danger', onClick: () => card.remove() }, 'حذف این پرسش')); list.append(card); };
  d.faq.forEach(add);
  body.append(h('div', { class: 'actions' }, h('button', { class: 'btn good', onClick: () => aiParts({ type, code, title: d.title, category: d.category, mode: 'faq', onResult: reload }) }, '✨ ساخت پرسش‌های متداول با AI')), list, h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => add() }, '➕ پرسش تازه'),
    h('button', { class: 'btn primary', onClick: async () => { try { const r = await api('PUT', `/api/item/${type}/${code}/faq`, { faq: [...list.children].map((c) => ({ q: c.querySelector('input').value, a: c.querySelector('textarea').value })) }); saved(r); await reload(); } catch (e) { errToast(e); } } }, 'ذخیره‌ی پرسش‌ها')));
}

// فرم و تعهدنامه: فایل آماده، یا متن را همین‌جا بنویسید
function forms(d, ctx) {
  const { body, reload, saved, type, code } = ctx;
  const name = h('input', { type: 'text', placeholder: 'مثلاً «تعهدنامه‌ی سکونت»' }), txt = h('textarea', { rows: 8, placeholder: 'متن فرم یا تعهدنامه…' });
  const kind = h('select', {}, h('option', { value: 'pledge' }, 'تعهدنامه'), h('option', { value: 'form' }, 'فرم'), h('option', { value: 'checklist' }, 'چک‌لیست'));
  body.append(h('div', { class: 'card col' }, h('h3', {}, 'نوشتن فرم یا تعهدنامه'), name, kind, txt, h('button', { class: 'btn primary', onClick: async () => {
    if (!name.value.trim() || !txt.value.trim()) return toast('عنوان و متن را بنویسید', { seconds: 3 });
    try { const r = await api('POST', `/api/item/${type}/${code}/attachment?name=${encodeURIComponent(`${name.value.trim()}.txt`)}&title=${encodeURIComponent(name.value.trim())}&kind=${kind.value}&downloadable=1`, undefined, { raw: new Blob([`\uFEFF${txt.value}`]) }); saved(r); await reload(); } catch (e) { errToast(e); }
  } }, 'ساختن فایل')));
  attach(d, ctx);
}

// عکس دستی: صفحه‌نمایش یا فیلم روی کامپیوتر → ثابت کردن لحظه → کشیدن ناحیه → برش
function screenPane(done) {
  let stream = null, r = null, drag = null;
  const v = h('video', { controls: true, muted: true, playsinline: true, style: 'width:100%;max-height:45dvh' });
  const pic = h('canvas'), top = h('canvas'), box = h('div', { class: 'stage', hidden: true }, pic, top);
  const stop = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; };
  const pt = (e) => { const b = top.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) }; };
  const rect = (p) => ({ x: Math.min(drag.x, p.x), y: Math.min(drag.y, p.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y) });
  const draw = () => { const c = top.getContext('2d'); c.clearRect(0, 0, top.width, top.height); if (!r) return; c.lineWidth = Math.max(3, top.width / 300); c.strokeStyle = '#fbbf24'; c.strokeRect(r.x * top.width, r.y * top.height, r.w * top.width, r.h * top.height); };
  top.addEventListener('pointerdown', (e) => { top.setPointerCapture(e.pointerId); drag = pt(e); });
  top.addEventListener('pointermove', (e) => { if (drag) { r = rect(pt(e)); draw(); } });
  top.addEventListener('pointerup', () => { drag = null; });
  const freeze = () => { if (!v.videoWidth) return toast('اول صفحه یا فیلم را انتخاب کنید', { seconds: 3 }); pic.width = top.width = v.videoWidth; pic.height = top.height = v.videoHeight; pic.getContext('2d').drawImage(v, 0, 0); r = null; draw(); box.hidden = false; };
  const use = () => { const k = r && r.w > 0.03 && r.h > 0.03 ? r : { x: 0, y: 0, w: 1, h: 1 }; const out = h('canvas'); out.width = Math.round(k.w * pic.width); out.height = Math.round(k.h * pic.height); out.getContext('2d').drawImage(pic, k.x * pic.width, k.y * pic.height, out.width, out.height, 0, 0, out.width, out.height); out.toBlob((b) => { box.hidden = true; done(new File([b], 'screen.webp', { type: 'image/webp' })); }, 'image/webp', 0.92); };
  const pick = h('input', { type: 'file', accept: 'video/*', 'aria-label': 'فیلم از کامپیوتر', onChange: (e) => { const f = e.target.files[0]; if (!f) return; stop(); v.srcObject = null; v.src = URL.createObjectURL(f); } });
  const share = h('button', { class: 'btn', onClick: async () => { try { stop(); stream = await navigator.mediaDevices.getDisplayMedia({ video: true }); v.removeAttribute('src'); v.srcObject = stream; await v.play(); } catch { toast('انتخاب صفحه انجام نشد (روی موبایل پشتیبانی نمی‌شود)', { seconds: 4 }); } } }, 'انتخاب صفحه یا پنجره');
  return { stop, el: h('div', { class: 'col' }, h('div', { class: 'row' }, share, pick), v, h('button', { class: 'btn good', onClick: freeze }, '📸 ثابت کردن این لحظه'), box, h('button', { class: 'btn primary', onClick: use }, 'استفاده از کادر (بدون کادر = کل عکس)')) };
}
