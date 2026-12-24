import { checklistPane } from './checklist.js';
import { h, clear, api, toast, errToast, modal, confirmBox, countdown, fa, when, copy } from './lib.js';
import { state, undo, loadItems, changePasswordDialog } from './app.js';

const STATE_L = { modified: 'تغییر کرده', added: 'تازه', deleted: 'حذف‌شده' };

// ---------- ارسال به گیت‌هاب ----------
export async function sendView({ view }) {
  view.append(h('h1', {}, 'ارسال تغییرها به گیت‌هاب'));
  const box = h('div', { class: 'col' }, h('div', { class: 'row' }, h('span', { class: 'spin' }), 'در حال مقایسه با مخزن…'));
  view.append(box);
  let st;
  try { st = await api('GET', '/api/github/status'); }
  catch (e) {
    clear(box);
    return box.append(h('div', { class: 'banner' }, e.message), h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '#/settings' }, '⚙️ رفتن به تنظیمات گیت‌هاب'), h('a', { class: 'btn', href: '#/help' }, '❓ راهنمای ساخت توکن')));
  }
  clear(box);
  const sel = new Set(st.mine.map((r) => r.path));
  const msg = h('input', { type: 'text', value: 'به‌روزرسانی محتوا از داشبورد', maxlength: 200 });
  const mode = h('select', {}, h('option', { value: 'pr', selected: st.mode === 'pr' }, 'پیشنهاد (Pull Request) — مالک مخزن بررسی و تأیید می‌کند [توصیه‌شده]'), h('option', { value: 'direct', selected: st.mode === 'direct' }, 'مستقیم روی شاخه‌ی اصلی (فقط برای مالک)'));
  const sendBtn = h('button', { class: 'btn primary' }, '☁️ ارسال');
  const row = (r, checked) => h('div', { class: 'row' }, h('input', { type: 'checkbox', checked, id: `c_${r.path}`, onChange: (e) => { e.target.checked ? sel.add(r.path) : sel.delete(r.path); upd(); } }), h('label', { for: `c_${r.path}`, style: 'margin:0;font-weight:500;direction:ltr' }, r.path), h('span', { class: `badge ${r.state === 'deleted' ? 'bad' : r.state === 'added' ? 'ok' : 'warn'}` }, STATE_L[r.state]));
  const upd = () => { sendBtn.disabled = !sel.size || !st.canPush; sendBtn.textContent = `☁️ ارسال ${fa(sel.size)} فایل`; };
  box.append(h('div', { class: 'card row' }, h('span', {}, '👤'), h('b', { dir: 'ltr' }, st.login), h('span', { class: 'muted' }, '·'), h('span', { dir: 'ltr' }, `${st.repo} / ${st.branch}`), h('span', { class: 'grow' }), st.canPush ? h('span', { class: 'badge ok' }, 'اجازه‌ی نوشتن دارید') : h('span', { class: 'badge bad' }, 'اجازه‌ی نوشتن ندارید')),
    !st.canPush ? h('div', { class: 'banner bad' }, 'حساب شما در این مخزن اجازه‌ی نوشتن ندارد. از مالک بخواهید شما را «Collaborator» کند (راهنما را در صفحه‌ی «راهنما» ببینید).') : null,
    st.truncated ? h('div', { class: 'banner' }, 'مخزن خیلی بزرگ است و مقایسه‌ی کامل ممکن نشد.') : null);
  if (!st.mine.length) box.append(h('div', { class: 'card empty' }, '✅ تغییر ارسال‌نشده‌ای از داشبورد ندارید.'));
  else box.append(h('div', { class: 'card col' }, h('h3', {}, `تغییرهای شما (${fa(st.mine.length)})`), st.mine.map((r) => row(r, true)),
    h('label', {}, 'پیام (چه کاری کردید؟)'), msg, h('label', {}, 'روش ارسال'), mode, h('div', { class: 'row' }, sendBtn)));
  if (st.otherCount) box.append(h('details', { class: 'card' }, h('summary', {}, `فایل‌های دیگری که با مخزن فرق دارند (${fa(st.otherCount)}) — از داشبورد نیستند`), h('div', { class: 'banner' }, 'این‌ها را خود شما از داشبورد تغییر نداده‌اید؛ شاید نسخه‌ی شما قدیمی‌تر است. بدون اطمینان ارسال نکنید، ممکن است کار دیگران را بازنویسی کند.'), st.other.map((r) => row(r, false))));
  box.append(h('div', { class: 'card col' }, h('h3', {}, '⬇️ دریافت آخرین نسخه از مخزن'), h('p', { class: 'muted small', style: 'margin:0' }, 'اگر همکار دیگری کار تازه‌ای وارد مخزن کرده، آن را بگیرید تا نسخه‌ی شما به‌روز بماند. فایل‌هایی که خودتان تغییر داده‌اید دست نمی‌خورد و پیش از دریافت نسخه‌ی پشتیبان گرفته می‌شود.'), h('div', {}, h('button', { class: 'btn', onClick: pullDialog }, 'مشاهده‌ی تازه‌ها'))));
  upd();
  sendBtn.addEventListener('click', async () => {
    const doSend = async () => {
      sendBtn.disabled = true; const t = toast('در حال ارسال… (ممکن است چند دقیقه طول بکشد)', { seconds: 0 });
      try { const r = await api('POST', '/api/github/send', { paths: [...sel], message: msg.value, mode: mode.value }); t.close(); view.querySelectorAll('.banner.ok').forEach((e) => e.remove()); box.prepend(h('div', { class: 'banner ok' }, r.mode === 'pr' ? '✅ پیشنهاد شما ساخته شد: ' : '✅ ارسال شد: ', h('a', { href: r.url, target: '_blank', rel: 'noopener' }, r.url))); toast('ارسال شد ✓', { kind: 'okk' }); setTimeout(() => location.reload(), 4000); }
      catch (e) { t.close(); errToast(e); upd(); }
    };
    if (mode.value === 'direct') { if (!await confirmBox('ارسال مستقیم', 'تغییرها مستقیم روی شاخه‌ی اصلی می‌نشیند و با این داشبورد قابل بازگشت نیست. مطمئنید؟', 'بله، مستقیم بفرست', true)) return; await countdown('ارسال تا ۵ ثانیه‌ی دیگر شروع می‌شود…', 5, doSend); }
    else await doSend();
  });
}
async function pullDialog() {
  let r; try { r = await api('GET', '/api/github/pull-preview'); } catch (e) { return errToast(e); }
  modal('تازه‌های مخزن', (box, close) => {
    if (!r.count) return box.append(h('div', { class: 'empty' }, '✅ نسخه‌ی شما با مخزن یکی است.'));
    const sel = new Set(r.rows.filter((x) => x.state !== 'conflict').map((x) => x.path));
    box.append(h('p', { class: 'muted small' }, `${fa(r.count)} فایل با مخزن فرق دارد.`), h('div', { style: 'max-height:50vh;overflow:auto' }, r.rows.map((x) => h('div', { class: 'row' }, h('input', { type: 'checkbox', checked: x.state !== 'conflict', disabled: x.state === 'conflict', id: `p_${x.path}`, onChange: (e) => (e.target.checked ? sel.add(x.path) : sel.delete(x.path)) }), h('label', { for: `p_${x.path}`, style: 'margin:0;font-weight:500;direction:ltr' }, x.path), h('span', { class: `badge ${x.state === 'conflict' ? 'bad' : x.state === 'new' ? 'ok' : 'warn'}` }, x.state === 'conflict' ? 'تداخل' : x.state === 'new' ? 'تازه' : 'نسخه‌ی جدیدتر')))),
      h('div', { class: 'row', style: 'margin-top:1rem' }, h('button', { class: 'btn primary', onClick: async () => { try { const o = await api('POST', '/api/github/pull', { paths: [...sel] }); close(); await loadItems(); toast(`${fa(o.count)} فایل دریافت شد ✓`, { kind: 'okk', seconds: 5, action: { label: 'بازگردانی', run: () => undo(o.snapshotId) } }); } catch (e) { errToast(e); } } }, 'دریافت انتخاب‌شده‌ها')));
  });
}

// ---------- کارهای من + نسخه‌های پشتیبان ----------
export async function logView({ view, parts }) {
  const [lg, sn] = await Promise.all([api('GET', '/api/log?limit=200'), api('GET', '/api/snapshots')]);
  const body = h('div'); let tab = parts?.[1] === 'check' ? 'check' : 'log';
  const paint = () => {
    clear(body);
    if (tab === 'check') { const box = h('div', { class: 'col' }); body.append(box); checklistPane(box).catch(errToast); }
    else if (tab === 'log') body.append(lg.events.length ? h('div', { class: 'col' }, lg.events.map((e) => h('div', { class: 'card row' }, h('span', { class: 'muted small', style: 'min-width:120px' }, when(e.time)), h('b', { class: 'grow' }, e.summary ?? `${e.action}${e.itemCode ? ` · ${e.itemCode}` : ''}`), h('span', { class: 'muted small' }, e.actor), e.result && e.result !== 'ok' ? h('span', { class: `badge ${e.result === 'done' ? 'ok' : 'bad'}` }, e.result) : null,
      e.snapshotId ? h('button', { class: 'btn sm', onClick: async () => { if (await confirmBox('بازگردانی', `به حالت پیش از «${e.summary ?? e.action}» برگردیم؟`, 'بازگردانی')) await undo(e.snapshotId); } }, '↩︎') : null))) : h('div', { class: 'empty' }, 'هنوز کاری ثبت نشده.'));
    else body.append(sn.snapshots.length ? h('div', { class: 'col' }, sn.snapshots.map((s) => h('div', { class: 'card row' }, h('span', { class: 'muted small', style: 'min-width:120px' }, when(s.time)), h('b', { class: 'grow' }, s.label), h('span', { class: 'muted small' }, `${fa(s.files.length + s.dirs.length)} مورد`), h('button', { class: 'btn sm', onClick: async () => { if (await confirmBox('بازگردانی', `به نسخه‌ی «${s.label}» برگردیم؟ پیش از آن از وضعیت فعلی هم پشتیبان گرفته می‌شود.`, 'بازگردانی')) await undo(s.id); } }, '↩︎ بازگردانی')))) : h('div', { class: 'empty' }, 'نسخه‌ی پشتیبانی نیست.'));
  };
  view.append(h('h1', {}, 'کارهای من'), h('div', { class: 'tabs' }, [['log', 'همه‌ی کارها'], ['snap', 'نسخه‌های پشتیبان'], ['check', 'چک‌لیست آزمایش']].map(([k, l]) => h('button', { class: k === tab ? 'on' : '', onClick: (e) => { tab = k; e.target.parentNode.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.target.classList.add('on'); paint(); } }, l))), body);
  paint();
}

// ---------- تنظیمات ----------
export async function settingsView({ view }) {
  let s = await api('GET', '/api/settings'); const bs = await api('GET', '/api/browser-status'); const meta = await api('GET', '/api/studio/meta');
  const a = {
    provider: h('select', {}, [['manual', 'دستی (کپی و چسباندن؛ بدون کلید)'], ['anthropic', 'Anthropic (Claude)'], ['openai', 'سرویس سازگار با OpenAI']].map(([v, l]) => h('option', { value: v, selected: s.ai.provider === v }, l))),
    model: h('input', { type: 'text', dir: 'ltr', value: s.ai.model, placeholder: 'خالی = claude-sonnet-5-6 (برای Anthropic)' }),
    baseUrl: h('input', { type: 'text', dir: 'ltr', value: s.ai.baseUrl, placeholder: 'برای سرویس سازگار: https://…/v1' }),
    key: h('input', { type: 'password', dir: 'ltr', autocomplete: 'off', placeholder: meta.ai.keySet ? 'کلید ذخیره شده — برای تغییر، کلید تازه' : 'کلید API' }),
    prompt: h('textarea', { rows: 9, value: s.ai.systemPrompt || meta.defaultPrompt }),
  };
  const f = {
    chromium: h('input', { type: 'text', dir: 'ltr', value: s.chromiumPath, placeholder: 'خالی = مسیر سراسری پیش‌فرض' }),
    browsers: h('input', { type: 'text', dir: 'ltr', value: s.browsersPath, placeholder: 'خالی = پوشه‌ی سراسری پیش‌فرض Playwright' }),
    mobile: h('input', { type: 'checkbox', id: 'mob', checked: s.mobileAccess }),
    repo: h('input', { type: 'text', dir: 'ltr', value: s.github.repo, placeholder: 'pourimoto/cafinetyar-docs' }), branch: h('input', { type: 'text', dir: 'ltr', value: s.github.branch }),
    mode: h('select', {}, h('option', { value: 'pr', selected: s.github.mode === 'pr' }, 'پیشنهاد (Pull Request)'), h('option', { value: 'direct', selected: s.github.mode === 'direct' }, 'مستقیم')),
    token: h('input', { type: 'password', dir: 'ltr', autocomplete: 'off', placeholder: s.githubTokenSet ? `ذخیره شده (${s.githubTokenHint}) — برای تغییر، توکن تازه را بچسبانید` : 'github_pat_…' }),
  };
  const save = async () => { try { s = await api('PUT', '/api/settings', { chromiumPath: f.chromium.value, browsersPath: f.browsers.value, mobileAccess: f.mobile.checked, github: { repo: f.repo.value, branch: f.branch.value, mode: f.mode.value }, githubToken: f.token.value, aiKey: a.key.value, ai: { provider: a.provider.value, model: a.model.value.trim(), baseUrl: a.baseUrl.value.trim(), systemPrompt: a.prompt.value.trim() === meta.defaultPrompt.trim() ? '' : a.prompt.value } }); a.key.value = ''; f.token.value = ''; toast('تنظیمات ذخیره شد ✓', { kind: 'okk' }); if (f.mobile.checked !== bs.__m) setTimeout(() => location.reload(), 800); } catch (e) { errToast(e); } };
  const st = (ok, yes, no) => h('span', { class: `badge ${ok ? 'ok' : 'bad'}` }, ok ? yes : no);
  const need = [
    ['Node.js ۲۰ یا بالاتر', Number(String(bs.node).split('.')[0]) >= 20, 'لازم', 'winget install OpenJS.NodeJS.LTS'],
    ['sharp و js-yaml (پردازش عکس و متن)', bs.sharp && bs.yaml, 'لازم', 'npm install'],
    ['Playwright', bs.playwright, 'عکس خودکار', 'npm run dashboard:setup'],
    ['کرومیوم', bs.ready, 'عکس خودکار', 'npx playwright install chromium'],
    ['ffmpeg', bs.ffmpeg, 'عکس از فیلم', 'winget install ffmpeg'],
    ['Python', bs.python, 'اختیاری (خوانایی و پیوند)', 'winget install Python.Python.3.12'],
  ];
  view.append(h('h1', {}, 'تنظیمات'),
    h('div', { class: 'card col' }, h('h2', { style: 'margin-top:0' }, 'پیش‌نیازها'), need.map(([name, ok, use, cmd]) => h('div', { class: 'row' }, h('span', { class: `badge ${ok ? 'ok' : 'bad'}` }, ok ? 'نصب است' : 'نصب نیست'), h('b', { class: 'grow' }, name), h('span', { class: 'muted small' }, use),
      ok ? null : h('button', { class: 'btn sm', onClick: () => copy(cmd) }, 'کپی دستور'), ok ? null : h('code', { dir: 'ltr' }, cmd))), h('p', { class: 'hint' }, 'دستور را در ترمینالِ پوشه‌ی پروژه بزنید، سپس داشبورد را ببندید و دوباره باز کنید.')),
    h('div', { class: 'card col' }, h('h2', { style: 'margin-top:0' }, '🌐 مرورگر (برای عکس خودکار)'),
      h('div', { class: 'row' }, st(bs.playwright, 'Playwright نصب است', 'Playwright نصب نیست'), st(bs.ready, 'کرومیوم آماده است', 'کرومیوم نصب نیست'), st(bs.ffmpeg, 'ffmpeg نصب است', 'ffmpeg نصب نیست (فقط برای فیلم)')),
      h('p', { class: 'hint', dir: 'ltr', style: 'text-align:left' }, bs.defaultPath ? `پیش‌فرض: ${bs.defaultPath}` : ''),
      h('label', {}, 'فایل اجرایی کرومیوم (اختیاری)'), f.chromium, h('p', { class: 'hint' }, 'اگر کرومیوم یا کروم را جای دیگری نصب کرده‌اید، مسیر فایل اجرایی آن را بنویسید. خالی بگذارید تا از نسخه‌ی سراسری Playwright استفاده شود (اگر نبود، نصب می‌شود).'),
      h('label', {}, 'پوشه‌ی مرورگرها (اختیاری)'), f.browsers, h('p', { class: 'hint' }, 'برای نصب مرورگر در جایی غیر از پوشه‌ی سراسری پیش‌فرض.'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onClick: async () => { const t = toast('در حال بررسی/نصب…', { seconds: 0 }); try { await save(); const r = await api('POST', '/api/browser-install'); t.close(); toast(r.ready ? 'مرورگر آماده است ✓' : 'نصب کامل نشد؛ اینترنت/فیلترشکن را بررسی کنید', { kind: r.ready ? 'okk' : 'err', seconds: 6 }); setTimeout(() => location.reload(), 1200); } catch (e) { t.close(); errToast(e); } } }, 'بررسی و نصب (فقط اگر نباشد)'))),
    h('div', { class: 'card col' }, h('h2', { style: 'margin-top:0' }, '📱 باز کردن از موبایل'),
      h('div', { class: 'row' }, f.mobile, h('label', { for: 'mob', style: 'margin:0' }, 'اجازه بده با موبایل (در همین شبکه‌ی خانه/دفتر) باز شود')),
      h('p', { class: 'hint' }, 'وقتی روشن باشد، کامپیوتر باید روشن بماند و داشبورد باز باشد. ورود با رمز همیشه لازم است. فقط روی شبکه‌ی مطمئن (Wi-Fi خانه یا دفتر) روشنش کنید؛ برای دسترسی از بیرون از «Tailscale» استفاده کنید (راهنما را ببینید).'),
      s.mobileAccess ? h('div', { class: 'banner ok' }, 'در موبایل این آدرس‌ها را در مرورگر بزنید: ', s.urls.slice(1).map((u) => h('div', { class: 'kbd' }, u))) : null),
    h('div', { class: 'card col' }, h('h2', { style: 'margin-top:0' }, '☁️ ارسال به گیت‌هاب'),
      h('label', {}, 'نام مخزن (نام‌کاربری/نام‌مخزن)'), f.repo, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', {}, 'شاخه'), f.branch), h('div', { class: 'grow' }, h('label', {}, 'روش پیش‌فرض ارسال'), f.mode)),
      h('label', {}, 'توکن دسترسی شخصی (فقط روی همین کامپیوتر ذخیره می‌شود و به مرورگر برنمی‌گردد)'), f.token,
      h('p', { class: 'hint' }, 'هر نفر توکن خودش را می‌سازد تا تغییرها به نام خودش ثبت شود. ساخت توکن: صفحه‌ی «راهنما».'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onClick: async () => { await save(); try { const r = await api('POST', '/api/github/check'); toast(`اتصال درست است ✓ ${r.login} ← ${r.repo} (${r.canPush ? 'اجازه‌ی نوشتن دارد' : 'فقط خواندن'})`, { kind: r.canPush ? 'okk' : 'err', seconds: 8 }); } catch (e) { errToast(e); } } }, 'آزمایش اتصال'),
        s.githubTokenSet ? h('button', { class: 'btn danger', onClick: async () => { await api('PUT', '/api/settings', { clearGithubToken: true }); toast('توکن پاک شد', { seconds: 3 }); location.reload(); } }, 'پاک کردن توکن') : null)),
    imageCard(),
    h('div', { class: 'card col' }, h('h2', { style: 'margin-top:0' }, '✨ هوش مصنوعی'),
      h('label', {}, 'روش'), a.provider, h('label', {}, 'نام مدل'), a.model, h('label', {}, 'آدرس سرویس (اختیاری برای Anthropic)'), a.baseUrl,
      h('label', {}, 'کلید API (فقط روی همین کامپیوتر؛ به مرورگر برنمی‌گردد)'), a.key,
      h('label', {}, 'دستور کلی (پرامپت سیستم) برای غنی‌سازی و ساخت'), a.prompt,
      h('p', { class: 'hint' }, 'با تغییر روش یا آدرس، کلید قبلی پاک می‌شود و باید دوباره وارد شود. بعد «ذخیره‌ی تنظیمات» را بزنید.')),
    h('div', { class: 'row', style: 'margin:1rem 0' }, h('button', { class: 'btn primary', onClick: save }, '💾 ذخیره‌ی تنظیمات'), h('button', { class: 'btn', onClick: changePasswordDialog }, '🔑 تغییر رمز عبور')),
    h('div', { class: 'card col' }, h('h2', { style: 'margin-top:0' }, '🤖 گزارش برای هوش مصنوعی و نسخه‌گذاری'),
      h('p', { class: 'muted small', style: 'margin:0' }, `نسخه‌ی سایت: ${fa(state.me.project)} · نسخه‌ی داشبورد: ${fa(state.me.version)}`),
      h('div', { class: 'row' }, h('button', { class: 'btn', onClick: async () => { const r = await api('GET', '/api/ai-summary'); copy(r.markdown); } }, '📋 کپی خلاصه‌ی وضعیت'), h('button', { class: 'btn', onClick: async () => { if (!await confirmBox('به‌روزرسانی PROJECT.md', 'بخش «وضعیت خودکار» فایل PROJECT.md با وضعیت امروز جایگزین شود؟ (بقیه‌ی فایل دست نمی‌خورد)', 'به‌روزرسانی')) return; const r = await api('POST', '/api/ai-summary/apply'); toast('PROJECT.md به‌روز شد ✓', { kind: 'okk', seconds: 5, action: { label: 'بازگردانی', run: () => undo(r.snapshotId) } }); } }, '📝 به‌روزرسانی PROJECT.md'), h('button', { class: 'btn', onClick: bumpDialog }, '🏷️ ثبت نسخه‌ی تازه'))));
}
async function bumpDialog() {
  const sg = await api('GET', '/api/version/suggest');
  modal('ثبت نسخه‌ی تازه', (box, close) => {
    const lv = h('select', {}, [['patch', 'اصلاحی (patch): متن، عکس، وضعیت'], ['minor', 'قابلیت/بخش تازه (minor)'], ['major', 'تغییر شکننده (major): ساختار یا آدرس‌ها']].map(([v, l]) => h('option', { value: v, selected: v === sg.level }, l)));
    const notes = h('textarea', { placeholder: 'هر خط یک تغییر، مثلاً:\nعکس مرحله‌های TAX-011 اضافه شد' });
    const pv = h('div', { class: 'banner info' }); const upd = () => { const n = sg.current.split('.').map(Number); const nx = lv.value === 'major' ? [n[0] + 1, 0, 0] : lv.value === 'minor' ? [n[0], n[1] + 1, 0] : [n[0], n[1], n[2] + 1]; pv.textContent = `${sg.current} ← ${nx.join('.')}`; }; lv.addEventListener('change', upd); upd();
    box.append(h('p', { class: 'muted' }, `پیشنهاد: ${sg.level} — ${sg.why}`), h('label', {}, 'نوع تغییر'), lv, pv, h('label', {}, 'شرح تغییرها'), notes,
      h('div', { class: 'row', style: 'margin-top:1rem' }, h('button', { class: 'btn primary', onClick: async () => { try { const r = await api('POST', '/api/version/bump', { level: lv.value, notes: notes.value }); close(); toast(`نسخه ${r.to} ثبت شد ✓`, { kind: 'okk', seconds: 5, action: { label: 'بازگردانی', run: () => undo(r.snapshotId) } }); } catch (e) { errToast(e); } } }, 'ثبت')));
  });
}

// ---------- راهنما ----------
export function helpView({ view }) {
  const sec = (t, ...c) => h('details', { class: 'card' }, h('summary', {}, t), h('div', { class: 'col' }, ...c));
  const p = (t) => h('p', { style: 'margin:.2rem 0' }, t);
  view.append(h('h1', {}, 'راهنمای داشبورد'),
    h('div', { class: 'banner info' }, 'هر کاری که اینجا انجام می‌دهید، پیش از آن نسخه‌ی پشتیبان گرفته می‌شود. بعد از هر ذخیره ۵ ثانیه دکمه‌ی «بازگردانی» می‌بینید و بعدش هم از «کارهای من» می‌توانید برگردید.'),
    sec('چه کار کنم تا یک راهنما 🟡 شود؟', p('۱) در «محتوا» راهنمایی را که برچسب «لحن کامل» دارد باز کنید. ۲) برگه‌ی «بازبینی» را باز کنید، سامانه‌ی رسمی را با دکمه‌اش باز کنید و مرحله‌ها را با صفحه‌ی واقعی مقایسه کنید. ۳) اگر چیزی غلط بود در «اطلاعات صفحه» یا «مراحل» اصلاحش کنید. ۴) همه‌ی تیک‌ها را بزنید و «🟡 تأییدشده» را بزنید.')),
    sec('چطور عکس به یک مرحله اضافه کنم؟', p('«مراحل و عکس» ← روی مرحله بزنید. می‌توانید عکس را بکشید و رها کنید، با Ctrl+V بچسبانید، لینک بدهید یا از عکس‌های خودکار/فیلم انتخاب کنید. با کشیدن روی عکس کادر قرمز بسازید تا آن بخش (کد ملی، موبایل…) تار شود.')),
    sec('عکس خودکار و فیلم', p('در «عکس خودکار» آدرس صفحه‌ی هر مرحله را می‌نویسید و داشبورد عکس پیش‌نویس می‌گیرد. در برگه‌ی «فیلم» هر راهنما می‌توانید فیلم ضبط‌شده‌ی خودتان را بارگذاری کنید تا از آن عکس بیرون بکشد. بعد عکس‌ها را در برگه‌ی «مراحل و عکس» انتخاب کنید.')),
    sec('ارسال به گیت‌هاب برای همکاران', p('هر همکار یک بار «توکن» می‌سازد و در تنظیمات می‌گذارد. بعد از کارش در «ارسال» دکمه‌ی ارسال را می‌زند؛ تغییرها به‌صورت «پیشنهاد» (Pull Request) برای مالک می‌رود و مالک در گیت‌هاب تأیید می‌کند.'),
      p('ساخت توکن (فقط یک‌بار): ۱) وارد حساب گیت‌هاب شوید. ۲) Settings ← Developer settings ← Personal access tokens ← Fine-grained tokens ← Generate new token. ۳) در Repository access همین مخزن را انتخاب کنید. ۴) در Permissions: «Contents» و «Pull requests» را روی Read and write بگذارید. ۵) Generate token را بزنید، توکن را کپی کنید و در «تنظیمات» داشبورد بچسبانید.'),
      p('اگر همکار هستید: مالک مخزن باید شما را از Settings ← Collaborators دعوت کند و شما دعوت را بپذیرید. شرح کامل: docs/GITHUB-SEND-GUIDE.md')),
    sec('باز کردن از موبایل', p('در «تنظیمات» گزینه‌ی موبایل را روشن کنید و آدرس نشان‌داده‌شده را در مرورگر موبایل (در همان Wi-Fi) بزنید. کامپیوتر باید روشن بماند. برای بیرون از خانه برنامه‌ی Tailscale را روی کامپیوتر و موبایل نصب کنید و با آدرس آن باز کنید.')),
    sec('واژه‌نامه', ['اطلاعات صفحه = بخش بالای هر فایل (عنوان، پاسخ کوتاه…)', 'پیش‌نویس 🔴 = هنوز تأیید نشده', 'تأییدشده متنی 🟡 = متن با سامانه‌ی رسمی تطبیق داده شده', 'تأییدشده تصویری 🟢 = علاوه بر متن، عکس مرحله‌ها هم دارد', 'لحن اپراتوری = متن به‌جای کاربر، از زبان کارمند نوشته شده و باید بازنویسی شود', 'نسخه‌ی پشتیبان = رونوشتی که پیش از هر تغییر گرفته می‌شود'].map(p)));
}

function imageCard() {
  const url = h('input', { type: 'url', dir: 'ltr' }), model = h('input', { type: 'text', dir: 'ltr' }), key = h('input', { type: 'password', dir: 'ltr', autocomplete: 'off' });
  const state = h('p', { class: 'hint' });
  const show = (r) => { url.value = r.url; model.value = r.model; key.value = ''; state.textContent = r.keySet ? '✅ کلید ثبت شده است' : 'کلیدی ثبت نشده است'; };
  api('GET', '/api/image-settings').then(show).catch(errToast);
  return h('div', { class: 'card col' }, h('h2', { style: 'margin-top:0' }, '🎨 ساخت تصویر (کلید خودتان)'), h('label', {}, 'آدرس سرویس (سازگار با OpenAI Images)'), url, h('label', {}, 'مدل'), model, h('label', {}, 'کلید API (خالی = بدون تغییر)'), key, state,
    h('div', { class: 'actions' }, h('button', { class: 'btn primary', onClick: async () => { try { show(await api('POST', '/api/image-settings', { url: url.value, model: model.value, key: key.value })); toast('ذخیره شد ✓', { kind: 'okk', seconds: 3 }); } catch (e) { errToast(e); } } }, 'ذخیره')));
}
