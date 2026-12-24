import { h, $, clear, api, setOnUnauth, toast, errToast, modal, qBadge, toneBadge, fa, when, debounce, normFa, copy } from './lib.js';
import { itemView } from './item.js';
import { captureView } from './capture.js';
import { commandsView, shotsView } from './ops.js';
import { toolsView } from './tools.js';
import { icon } from './icons.js';
import { newItemDialog, terminalButton } from './studio.js';
import { sendView, logView, settingsView, helpView } from './admin.js';

const app = document.getElementById('app');
export const state = { me: null, items: [], types: {}, toneKnown: false, listeners: new Set() };

// ---------- تم ----------
const theme = localStorage.getItem('cd_theme');
if (theme) document.documentElement.dataset.theme = theme;
const toggleTheme = () => {
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme:dark)').matches);
  const next = dark ? 'light' : 'dark'; document.documentElement.dataset.theme = next; localStorage.setItem('cd_theme', next);
};

// ---------- بارگذاری فهرست و رویدادهای زنده ----------
export async function loadItems() {
  const r = await api('GET', '/api/items');
  state.items = r.items; state.types = r.types; state.toneKnown = r.toneKnown;
  for (const f of state.listeners) f();
}
let es;
function connectEvents() {
  es?.close();
  es = new EventSource('/api/events');
  es.onmessage = async (e) => {
    const d = JSON.parse(e.data);
    if (d.t !== 'items') return;
    const before = new Set(state.items.map((i) => `${i.type}:${i.code}`));
    await loadItems();
    const fresh = state.items.filter((i) => !before.has(`${i.type}:${i.code}`));
    if (fresh.length) toast(`مورد تازه پیدا شد: ${fresh.slice(0, 3).map((i) => i.code).join('، ')}${fresh.length > 3 ? ` و ${fa(fresh.length - 3)} مورد دیگر` : ''}`, { seconds: 6, action: { label: 'دیدن', run: () => (location.hash = `#/item/${fresh[0].type}/${fresh[0].code}`) } });
  };
}

// ---------- ورود ----------
function loginView(msg) {
  clear(app);
  const mobile = h('input', { type: 'tel', inputmode: 'numeric', autocomplete: 'username', placeholder: '۰۹۱۲۳۴۵۶۷۸۹', dir: 'ltr', style: 'text-align:right' });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', dir: 'ltr', style: 'text-align:right' });
  const err = h('div', { class: 'field-err', role: 'alert' }, msg ?? '');
  const go = async (ev) => {
    ev?.preventDefault(); err.textContent = '';
    try { await api('POST', '/api/login', { mobile: mobile.value, password: pw.value }); await boot(); }
    catch (e) { err.textContent = e.message; pw.select(); }
  };
  app.append(h('div', { class: 'login' }, h('form', { class: 'card col', onSubmit: go },
    h('div', { class: 'brand' }, h('img', { src: '/logo.svg', alt: '' }), h('span', {}, 'داشبورد کافی‌نت‌یار')),
    h('div', {}, h('label', { for: 'm' }, 'شماره موبایل'), (mobile.id = 'm', mobile)),
    h('div', {}, h('label', { for: 'p' }, 'رمز عبور'), (pw.id = 'p', pw)),
    err,
    h('button', { class: 'btn primary', type: 'submit' }, 'ورود'),
    h('p', { class: 'hint center' }, 'فقط شماره‌های تأییدشده می‌توانند وارد شوند.'))));
  mobile.focus();
}
setOnUnauth(() => { es?.close(); loginView('نشست شما تمام شد؛ دوباره وارد شوید.'); });

// ---------- رمز عبور ----------
export function changePasswordDialog() {
  modal('تغییر رمز عبور', (box, close) => {
    const cur = h('input', { type: 'password', autocomplete: 'current-password' }), n1 = h('input', { type: 'password', autocomplete: 'new-password' }), n2 = h('input', { type: 'password', autocomplete: 'new-password' });
    const err = h('div', { class: 'field-err' });
    box.append(h('label', {}, 'رمز فعلی'), cur, h('label', {}, 'رمز تازه (حداقل ۸ نویسه)'), n1, h('label', {}, 'تکرار رمز تازه'), n2, err,
      h('div', { class: 'row', style: 'margin-top:1rem' }, h('button', { class: 'btn primary', onClick: async () => {
        err.textContent = '';
        if (n1.value !== n2.value) { err.textContent = 'تکرار رمز با رمز تازه یکی نیست'; return; }
        try { await api('POST', '/api/change-password', { current: cur.value, next: n1.value }); close(); toast('رمز تغییر کرد؛ دوباره وارد شوید', { kind: 'okk' }); loginView(); } catch (e) { err.textContent = e.message; }
      } }, 'ذخیره‌ی رمز تازه')));
    cur.focus();
  });
}

// ---------- قالب اصلی ----------
const NAV = [['home', 'امروز', '🏠'], ['items', 'محتوا', '📄'], ['tools', 'ابزارها', '🧰'], ['commands', 'کارها', '▶️'], ['shots', 'عکس خودکار', '📸'], ['send', 'ارسال', '☁️'], ['log', 'کارهای من', '🕘'], ['settings', 'تنظیمات', '⚙️'], ['help', 'راهنما', '❓']];
const SEC = ['tools', 'shots', 'log', 'settings', 'help'];
const view = h('main', { class: 'main', id: 'view', tabindex: '-1' });
let navEl;

function shell() {
  clear(app);
  navEl = h('nav', { class: 'nav', 'aria-label': 'منوی اصلی' });
  app.append(h('div', { class: 'shell' },
    h('aside', { class: 'side' },
      h('div', { class: 'brand' }, h('img', { src: '/logo.svg', alt: '' }), h('span', {}, 'کافی‌نت‌یار')), navEl,
      h('div', { class: 'side-foot small muted', style: 'padding:1rem .6rem' },
        h('div', {}, `کاربر: ${state.me.mobile}`), h('div', {}, `داشبورد ${fa(state.me.version)} · سایت ${fa(state.me.project)}`),
        h('div', { class: 'row', style: 'margin-top:.4rem' }, h('button', { class: 'btn sm', onClick: toggleTheme }, '🌓 تم'), h('button', { class: 'btn sm', onClick: changePasswordDialog }, '🔑 رمز'), h('button', { class: 'btn sm', onClick: async () => { await api('POST', '/api/logout'); es?.close(); loginView(); } }, 'خروج')))),
    view), terminalButton());
}
function paintNav(route) {
  clear(navEl);
  const unseen = state.items.filter((i) => i.flags.isNew || i.flags.changed).length;
  for (const [id, label] of [...NAV, ['more', 'بیشتر']]) {
    const on = route === id || (id === 'items' && route === 'item') || (id === 'more' && SEC.includes(route));
    navEl.append(h('a', { href: `#/${id}`, class: `${on ? 'on' : ''} ${SEC.includes(id) ? 'sec' : ''} ${id === 'more' ? 'more' : ''}`, 'aria-current': on ? 'page' : null }, icon(id), label, id === 'items' && unseen ? h('span', { class: 'dot' }, fa(unseen)) : null));
  }
}

// ---------- مسیریاب ----------
let cleanup = null;
export async function route() {
  if (!state.me) return;
  cleanup?.(); cleanup = null;
  const parts = location.hash.replace(/^#\/?/, '').split('?')[0].split('/').map(decodeURIComponent);
  const r = parts[0] || 'home';
  paintNav(r);
  clear(view);
  const ctx = { view, parts, onLeave: (f) => (cleanup = f) };
  try {
    if (r === 'home') await homeView(ctx);
    else if (r === 'items') itemsView(ctx);
    else if (r === 'item') await itemView(ctx);
    else if (r === 'capture') await captureView(ctx);
    else if (r === 'tools') await toolsView(ctx);
    else if (r === 'commands') await commandsView(ctx);
    else if (r === 'shots') await shotsView(ctx);
    else if (r === 'send') await sendView(ctx);
    else if (r === 'log') await logView(ctx);
    else if (r === 'settings') await settingsView(ctx);
    else if (r === 'help') helpView(ctx);
    else if (r === 'more') view.append(h('h1', {}, 'بیشتر'), h('div', { class: 'more-list' }, NAV.filter(([id]) => SEC.includes(id)).map(([id, label]) => h('a', { class: 'card more-card', href: `#/${id}` }, icon(id), h('b', {}, label)))));
    else view.append(h('div', { class: 'empty' }, 'این صفحه پیدا نشد. ', h('a', { href: '#/home' }, 'برگشت به صفحه‌ی اول')));
  } catch (e) { view.append(h('div', { class: 'banner bad' }, e.message)); }
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);

// ---------- «امروز» ----------
async function homeView({ view }) {
  const guides = state.items.filter((i) => i.type === 'guides');
  const q = (x) => guides.filter((g) => g.quality === x).length;
  const unseen = state.items.filter((i) => i.flags.isNew || i.flags.changed);
  const ready = guides.filter((g) => g.quality === 'draft' && g.tone === 'done');
  const [cmds, gh] = await Promise.all([api('GET', '/api/commands'), api('GET', '/api/snapshots')]);
  view.append(h('a', { class: 'btn', href: '#/log/check' }, 'چک‌لیست آزمایش داشبورد'));
  view.append(h('div', { class: 'topbar' }, h('h1', {}, 'امروز چه کاری مهم‌تر است؟'), h('button', { class: 'btn sm', onClick: async () => { await api('POST', '/api/rescan'); await loadItems(); toast('همه‌چیز دوباره بررسی شد ✓', { kind: 'okk' }); route(); } }, '🔄 بررسی دوباره‌ی همه')));
  if (state.me.initialPassword) view.append(h('div', { class: 'banner' }, '🔑 هنوز با رمز اولیه وارد می‌شوید. برای امنیت، رمز خودتان را بگذارید. ', h('button', { class: 'btn sm', onClick: changePasswordDialog }, 'تغییر رمز')));
  if (!state.toneKnown) view.append(h('div', { class: 'banner info' }, 'وضعیت «لحن» هنوز سنجیده نشده. در بخش «کارها» روی «بررسی لحن» بزنید.'));
  const cards = h('div', { class: 'grid' });
  cards.append(h('div', { class: 'card col' }, h('h3', {}, unseen.length ? `🆕 ${fa(unseen.length)} مورد تازه یا تغییرکرده` : '✅ موردی منتظر دیدن نیست'),
    unseen.length ? h('div', { class: 'row' }, ...unseen.slice(0, 6).map((i) => h('a', { class: 'badge', href: `#/item/${i.type}/${i.code}` }, i.code))) : h('p', { class: 'muted small' }, 'هر فایل تازه‌ای که به پوشه‌ی محتوا اضافه شود، همین‌جا نشان داده می‌شود.'),
    unseen.length ? h('button', { class: 'btn sm', onClick: async () => { await api('POST', '/api/seen', { all: true }); await loadItems(); route(); } }, 'همه را دیدم') : null));
  cards.append(h('div', { class: 'card col' }, h('h3', {}, `🟡 ${fa(ready.length)} راهنما آمادهٔ بازبینی است`), h('p', { class: 'muted small' }, 'لحن این‌ها درست شده و فقط تطبیق با سامانه‌ی رسمی مانده.'),
    h('div', { class: 'row' }, ...ready.slice(0, 5).map((i) => h('a', { class: 'badge', href: `#/item/guides/${i.code}/review` }, i.code))), h('a', { class: 'btn primary', href: '#/items/guides?f=ready' }, 'شروع بازبینی')));
  cards.append(h('div', { class: 'card col' }, h('h3', {}, '☁️ ارسال تغییرها'), h('p', { class: 'muted small' }, 'تغییرهایی که اینجا داده‌اید به‌صورت پیشنهاد (Pull Request) برای مالک مخزن فرستاده می‌شود.'), h('a', { class: 'btn', href: '#/send' }, 'دیدن و ارسال')));
  view.append(cards);
  view.append(h('h2', {}, 'وضعیت راهنماها'), h('div', { class: 'card row' }, h('span', { class: 'badge bad' }, `🔴 ${fa(q('draft'))} پیش‌نویس`), h('span', { class: 'badge warn' }, `🟡 ${fa(q('verified-text'))} تأییدشده (متن)`), h('span', { class: 'badge ok' }, `🟢 ${fa(q('verified-visual'))} تأییدشده (تصویری)`), h('span', { class: 'badge gray' }, `⏳ ${fa(guides.filter((g) => g.tone === 'pending').length)} هنوز لحن اپراتوری`), h('span', { class: 'grow' }), h('a', { class: 'btn sm', href: '#/items/guides' }, 'همه‌ی راهنماها')));
  const svc = cmds.running;
  if (svc.length) view.append(h('div', { class: 'banner ok' }, '🌐 پیش‌نمایش سایت روشن است: ', h('a', { href: svc[0].url ?? 'http://localhost:4321/', target: '_blank', rel: 'noopener' }, svc[0].url ?? 'http://localhost:4321/')));
  view.append(h('h2', {}, 'ابزارهای سریع'), h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/commands' }, '▶️ اجرای بررسی‌ها'), h('a', { class: 'btn', href: '#/shots' }, '📸 عکس خودکار'), h('a', { class: 'btn', href: '#/items/guides' }, '🎥 ضبط تصویر (از صفحه‌ی هر راهنما)'), h('button', { class: 'btn', onClick: async () => { const r = await api('GET', '/api/ai-summary'); copy(r.markdown); } }, '🤖 کپی خلاصه برای هوش مصنوعی')));
}

// ---------- فهرست محتوا ----------
function itemsView({ view, parts }) {
  const type = parts[1] && state.types[parts[1]] ? parts[1] : 'guides';
  const qs = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const st = { text: '', quality: '', tone: '', cat: '', f: qs.get('f') ?? '', sel: new Set() };
  const body = h('div');
  const search = h('input', { type: 'search', placeholder: 'جستجو: کد، عنوان…', 'aria-label': 'جستجو' });
  const qSel = h('select', { 'aria-label': 'وضعیت' }, h('option', { value: '' }, 'همه‌ی وضعیت‌ها'), h('option', { value: 'draft' }, '🔴 پیش‌نویس'), h('option', { value: 'verified-text' }, '🟡 متنی'), h('option', { value: 'verified-visual' }, '🟢 تصویری'));
  const tSel = h('select', { 'aria-label': 'لحن' }, h('option', { value: '' }, 'همه‌ی لحن‌ها'), h('option', { value: 'done' }, '✅ لحن کامل'), h('option', { value: 'pending' }, '⏳ اول بازنویسی'));
  const cSel = h('select', { 'aria-label': 'دسته' }, h('option', { value: '' }, 'همه‌ی دسته‌ها'));
  const paint = () => {
    const items = state.items.filter((i) => i.type === type);
    const cats = [...new Set(items.map((i) => i.category).filter(Boolean))].sort();
    if (cSel.options.length <= 1) for (const c of cats) cSel.append(h('option', { value: c }, c));
    const t = normFa(st.text);
    let rows = items.filter((i) => (!t || normFa(`${i.code} ${i.title}`).includes(t)) && (!st.quality || i.quality === st.quality) && (!st.tone || i.tone === st.tone) && (!st.cat || i.category === st.cat));
    if (st.f === 'ready') rows = rows.filter((i) => i.quality === 'draft' && i.tone === 'done');
    if (st.f === 'unseen') rows = rows.filter((i) => i.flags.isNew || i.flags.changed);
    clear(body);
    if (!rows.length) return body.append(h('div', { class: 'empty' }, 'موردی با این فیلتر پیدا نشد.'));
    body.append(h('div', { class: 'muted small' }, `${fa(rows.length)} مورد`), h('div', { class: 'card pad0 tablewrap' }, h('table', { class: 'responsive' },
      h('thead', {}, h('tr', {}, ...['کد', 'عنوان', 'وضعیت', type === 'guides' ? 'لحن' : '', type === 'guides' ? 'مرحله/عکس' : '', 'اولویت', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.slice(0, 400).map((i) => h('tr', { tabindex: 0, onClick: () => (location.hash = `#/item/${type}/${i.code}`), onKeydown: (e) => { if (e.key === 'Enter') location.hash = `#/item/${type}/${i.code}`; } },
        h('td', { 'data-l': 'کد' }, h('b', {}, i.code)), h('td', { class: 'wrap', 'data-l': 'عنوان' }, i.title), h('td', { 'data-l': 'وضعیت' }, qBadge(i.quality)),
        h('td', { 'data-l': 'لحن' }, type === 'guides' ? toneBadge(i.tone) : ''), h('td', { 'data-l': 'مرحله/عکس' }, type === 'guides' ? `${fa(i.steps.total)} / ${fa(i.steps.withImage)}` : ''),
        h('td', { 'data-l': 'اولویت' }, i.priority), h('td', {}, i.flags.isNew ? h('span', { class: 'badge' }, 'جدید') : i.flags.changed ? h('span', { class: 'badge warn' }, 'تغییر کرد') : '', i.errors.length ? h('span', { class: 'badge bad', title: i.errors.join(' | ') }, 'خطا') : '')))))));
    if (rows.length > 400) body.append(h('p', { class: 'muted small' }, 'فقط ۴۰۰ مورد اول نشان داده شد؛ جستجو یا فیلتر کنید.'));
  };
  const onText = debounce(() => { st.text = search.value; paint(); }, 200);
  search.addEventListener('input', onText); qSel.addEventListener('change', () => { st.quality = qSel.value; paint(); }); tSel.addEventListener('change', () => { st.tone = tSel.value; paint(); }); cSel.addEventListener('change', () => { st.cat = cSel.value; paint(); });
  view.append(h('div', { class: 'topbar' }, h('h1', {}, 'محتوا'), h('button', { class: 'btn primary', onClick: () => newItemDialog(type).catch(errToast) }, '➕ مورد تازه / واردکردن')), h('div', { class: 'tabs', role: 'tablist' }, Object.entries(state.types).map(([k, v]) => h('button', { class: k === type ? 'on' : '', role: 'tab', onClick: () => (location.hash = `#/items/${k}`) }, `${v} (${fa(state.items.filter((i) => i.type === k).length)})`))),
    h('div', { class: 'row' }, h('div', { class: 'grow', style: 'min-width:200px' }, search), qSel, type === 'guides' ? tSel : null, cSel,
      st.f ? h('button', { class: 'btn sm', onClick: () => (location.hash = `#/items/${type}`) }, `فیلتر «${st.f === 'ready' ? 'آماده‌ی بازبینی' : 'تازه‌ها'}» ✕`) : null), body);
  paint();
  state.listeners.add(paint);
  return void (arguments[0].onLeave(() => state.listeners.delete(paint)));
}

export async function undo(snapshotId) {
  try { const r = await api('POST', '/api/undo', { snapshotId }); await loadItems(); toast(`بازگردانی شد: ${r.label}`, { kind: 'okk', seconds: 5, action: { label: 'لغوِ بازگردانی', run: () => undo(r.undoId) } }); route(); } catch (e) { errToast(e); }
}

// ---------- راه‌اندازی ----------
async function boot() {
  try { state.me = await api('GET', '/api/me'); } catch { return loginView(); }
  await loadItems();
  shell(); connectEvents();
  state.listeners.add(() => { if (navEl) paintNav((location.hash.replace(/^#\/?/, '').split('?')[0].split('/')[0]) || 'home'); });
  if (!location.hash) location.hash = '#/home'; else route();
}
boot();
