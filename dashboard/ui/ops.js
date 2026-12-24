import { h, clear, api, toast, errToast, modal, confirmBox, countdown, fa, when, copy, siteUrl } from './lib.js';
import { state, undo, loadItems } from './app.js';

const RISK = { safe: ['بی‌خطر', 'ok'], file: ['فایل‌ها را تغییر می‌دهد (قابل بازگردانی)', 'warn'], draft: ['فقط عکس پیش‌نویس می‌سازد', 'ok'], external: ['⚠️ اثر بیرونی یا هزینه دارد', 'bad'], service: ['سرویس روشن/خاموش', 'gray'] };
const advanced = () => localStorage.getItem('cd_adv') === '1';
let cmdCache = null;
const getCmds = async (fresh) => (cmdCache = !fresh && cmdCache ? cmdCache : await api('GET', '/api/commands'));
const findCmd = async (script) => (await getCmds()).groups.flatMap((g) => g.items).find((i) => i.script === script);

// اجرای یک دستور با رفتار سه‌نوعی: بی‌خطر | تغییر فایل (toast بازگردانی ۵ ثانیه‌ای) | اثر بیرونی (تأیید + شمارش‌معکوس لغو)
export async function runJobUI({ script, label, params = {}, quiet, onDone }) {
  const cmd = await findCmd(script);
  const risk = cmd?.risk ?? 'safe';
  label = label ?? cmd?.label ?? script;
  let confirm = false;
  if (risk === 'external') {
    if (!await confirmBox(label, 'این کار روی اینترنت اثر دارد یا هزینه‌ی توکن دارد و بعد از اجرا قابل بازگشت نیست. ادامه می‌دهید؟', 'بله، ادامه', true)) return;
    const go = await countdown(`«${label}» تا ۵ ثانیه‌ی دیگر شروع می‌شود…`, 5, async () => {});
    if (!go) return; confirm = true;
  }
  if (cmd?.needsBrowser) {
    const bs = await api('GET', '/api/browser-status');
    if (!bs.ready) {
      if (!await confirmBox('مرورگر لازم است', 'برای عکس خودکار، مرورگر کرومیوم باید روی این کامپیوتر باشد و هنوز نصب نیست. اکنون نصب شود؟ (حدود ۱۵۰ مگابایت، فقط یک بار و به‌صورت سراسری)', 'نصب کن')) return;
      const t = toast('در حال نصب مرورگر… چند دقیقه صبر کنید', { seconds: 0 });
      try { const r = await api('POST', '/api/browser-install'); t.close(); if (!r.ready) return toast('نصب کامل نشد. اینترنت/فیلترشکن را بررسی کنید و از «تنظیمات» دوباره امتحان کنید.', { kind: 'err', seconds: 9 }); } catch (e) { t.close(); return errToast(e); }
    }
  }
  let job;
  try { job = await api('POST', '/api/run', { script, params, confirm }); } catch (e) { return errToast(e); }
  if (risk === 'service') {
    toast(`«${label}» روشن شد؛ چند ثانیه صبر کنید تا آماده شود.`, { kind: 'okk', seconds: 5 });
    onDone?.(job); return job;
  }
  return watch(job, { label, risk, onDone, script });
}

function watch(job, { label, risk, onDone, script }) {
  return new Promise((resolve) => {
    const out = h('pre', { class: 'out', 'aria-label': 'خروجی فنی' });
    const status = h('div', { class: 'row' }, h('span', { class: 'spin' }), h('b', {}, `در حال اجرا: ${label}…`));
    const result = h('div', { class: 'col' });
    const stopBtn = h('button', { class: 'btn danger sm', onClick: async () => { try { await api('POST', `/api/job/${job.id}/stop`); } catch (e) { errToast(e); } } }, '⏹ توقف');
    modal(label, (box, close) => {
      box.append(status, h('div', { class: 'row' }, h('span', { class: 'muted small' }, 'دستور معادل:'), h('code', { dir: 'ltr', class: 'grow' }, `npm run ${script}`), h('button', { class: 'btn sm', onClick: () => copy(`npm run ${script}`) }, 'کپی')), result, h('div', { class: 'row' }, stopBtn, h('button', { class: 'btn sm', onClick: () => copy(out.textContent) }, '📋 کپی گزارش برای هوش مصنوعی')),
        h('details', { open: localStorage.getItem('cd_adv') === '1' }, h('summary', {}, 'جزئیات فنی'), out));
      const es = new EventSource(`/api/job/${job.id}/stream`);
      es.onmessage = async (e) => {
        const m = JSON.parse(e.data);
        if (m.t === 'out') { out.textContent += m.text; out.scrollTop = out.scrollHeight; return; }
        es.close(); stopBtn.remove();
        clear(status); const ok = m.status === 'done';
        status.append(h('span', {}, ok ? '✅' : m.status === 'cancelled' || m.status === 'stopped' ? '⏹' : '❌'), h('b', {}, ok ? 'انجام شد' : m.status === 'cancelled' || m.status === 'stopped' ? 'متوقف شد' : 'ناموفق بود'));
        if (m.summary) result.append(h('div', { class: `banner ${ok ? 'ok' : 'bad'}`, style: 'direction:rtl' }, m.summary));
        if (m.changed?.length) result.append(h('div', { class: 'muted small' }, `${fa(m.changed.length)} فایل تغییر کرد`));
        if (m.snapshotId && m.changed?.length) {
          result.append(h('button', { class: 'btn', onClick: async () => { close(); await undo(m.snapshotId); } }, '↩︎ بازگردانی این تغییرها'));
          toast(`«${label}» انجام شد — ${fa(m.changed.length)} فایل تغییر کرد`, { seconds: 5, action: { label: 'بازگردانی', run: () => undo(m.snapshotId) } });
        }
        await loadItems(); await onDone?.(m); resolve(m);
      };
      es.onerror = () => { es.close(); };
    });
  });
}

// ---------- صفحه‌ی «کارها» ----------
export async function commandsView({ view }) {
  const d = await getCmds(true);
  const codes = state.items.filter((i) => i.type === 'guides').map((i) => i.code);
  const adv = advanced();
  view.append(h('div', { class: 'topbar' }, h('h1', {}, 'کارها (بدون ترمینال)'), h('div', { class: 'row' }, h('input', { type: 'checkbox', id: 'adv', checked: adv, onChange: (e) => { localStorage.setItem('cd_adv', e.target.checked ? '1' : '0'); location.reload(); } }), h('label', { for: 'adv', style: 'margin:0' }, 'نمایش کارهای پیشرفته'))));
  if (d.running.length) view.append(h('div', { class: 'banner ok row' }, '🌐 پیش‌نمایش سایت روشن است: ', h('a', { href: siteUrl(d.running[0].url) ?? '#', target: '_blank', rel: 'noopener' }, siteUrl(d.running[0].url) ?? 'آماده می‌شود…'), ...(d.running[0].lanUrls ?? []).map((u) => h('span', { class: 'kbd', dir: 'ltr' }, u)), h('span', { class: 'grow' }), h('button', { class: 'btn sm danger', onClick: async () => { await api('POST', `/api/job/${d.running[0].id}/stop`); toast('خاموش شد', { seconds: 3 }); location.reload(); } }, 'خاموش کن')));
  for (const g of d.groups) {
    const items = g.items.filter((i) => adv || !i.advanced);
    if (!items.length) continue;
    view.append(h('h2', {}, g.title), h('div', { class: 'grid' }, items.map((c) => {
      const [rt, rk] = RISK[c.risk] ?? RISK.safe;
      return h('div', { class: 'card col' }, h('b', {}, c.label), h('p', { class: 'muted small', style: 'margin:0' }, c.what ?? ''), h('div', {}, h('span', { class: `badge ${rk}` }, rt)),
        c.script === 'frames' ? h('p', { class: 'hint' }, 'از صفحه‌ی هر راهنما، برگه‌ی «فیلم» انجام می‌شود.')
          : h('button', { class: 'btn primary', onClick: () => start(c, codes) }, c.risk === 'service' ? '▶ روشن کن' : '▶ اجرا'));
    })));
  }
  if (d.jobs.length) view.append(h('h2', {}, 'آخرین اجراها'), h('div', { class: 'card col' }, d.jobs.map((j) => h('div', { class: 'row' }, h('span', {}, j.status === 'done' ? '✅' : j.status === 'running' ? '⏳' : '❌'), h('b', {}, j.label), h('span', { class: 'muted small grow' }, j.summary?.slice(0, 120)), h('span', { class: 'muted small' }, when(j.startedAt))))));
}

async function start(c, codes) {
  const params = {};
  if (c.needsCode || c.script === 'shoot') {
    const ok = await new Promise((resolve) => modal(c.label, (box, close) => {
      const code = h('input', { type: 'text', list: 'codes', placeholder: 'مثلاً TAX-011', dir: 'ltr' });
      const all = h('input', { type: 'checkbox', id: 'all' }), mob = h('input', { type: 'checkbox', id: 'mob' });
      box.append(h('label', {}, 'کد راهنما'), code, h('datalist', { id: 'codes' }, codes.map((x) => h('option', { value: x }))),
        c.script === 'shoot' ? h('div', { class: 'col' }, h('div', { class: 'row' }, all, h('label', { for: 'all', style: 'margin:0' }, 'همه‌ی راهنماهای فعال (چند دقیقه طول می‌کشد)')), h('div', { class: 'row' }, mob, h('label', { for: 'mob', style: 'margin:0' }, 'با اندازه‌ی موبایل'))) : null,
        h('div', { class: 'row', style: 'margin-top:1rem' }, h('button', { class: 'btn primary', onClick: () => { params.code = code.value.trim().toUpperCase(); params.all = all.checked; params.mobile = mob.checked; close(); resolve(true); } }, 'ادامه'), h('button', { class: 'btn', onClick: () => { close(); resolve(false); } }, 'انصراف')));
    }));
    if (!ok) return;
  }
  if (c.advanced) {
    const extra = await new Promise((resolve) => modal(c.label, (box, close) => {
      const x = h('input', { type: 'text', dir: 'ltr', placeholder: 'گزینه‌های اضافی (اختیاری) مثل --list' });
      box.append(h('p', { class: 'muted' }, c.what), x, h('div', { class: 'row', style: 'margin-top:1rem' }, h('button', { class: 'btn primary', onClick: () => { close(); resolve(x.value.trim() || ''); } }, 'اجرا'), h('button', { class: 'btn', onClick: () => { close(); resolve(null); } }, 'انصراف')));
    }));
    if (extra === null) return; if (extra) params.extra = extra;
  }
  await runJobUI({ script: c.script, params });
}

// ---------- عکس خودکار (targets.json با فرم) ----------
export async function shotsView({ view }) {
  const t = await api('GET', '/api/targets');
  const guides = t.guides ?? {};
  const allCodes = state.items.filter((i) => i.type === 'guides').map((i) => i.code);
  const sel = new URLSearchParams(location.hash.split('?')[1] ?? '').get('c');
  const main = h('div');
  const list = h('div', { class: 'card col', style: 'max-height:60vh;overflow:auto' });
  const search = h('input', { type: 'search', placeholder: 'جستجوی کد…' });
  const paintList = () => { clear(list); const q = search.value.trim().toUpperCase(); for (const [code, g] of Object.entries(guides)) { if (q && !code.includes(q) && !(g._title ?? '').includes(q)) continue; list.append(h('button', { class: `btn sm ${sel === code ? 'primary' : ''}`, style: 'justify-content:flex-start', onClick: () => open(code) }, `${g.enabled === false ? '⚪' : '🟢'} ${code} — ${g._title ?? ''} (${fa(g.steps?.length ?? 0)})`)); } if (!list.children.length) list.append(h('div', { class: 'muted' }, 'موردی نیست')); };
  search.addEventListener('input', paintList);
  const open = (code) => {
    clear(main);
    const g = JSON.parse(JSON.stringify(guides[code] ?? { auto: true, enabled: true, steps: [{ n: 1, url: 'https://', alt: '', waitFor: 'body' }], _title: state.items.find((i) => i.code === code)?.title ?? '' }));
    const stepsBox = h('div', { class: 'col' });
    const paintSteps = () => {
      clear(stepsBox);
      g.steps.forEach((s, i) => stepsBox.append(h('div', { class: 'card col' }, h('div', { class: 'row' }, h('b', {}, `مرحله‌ی ${fa(i + 1)}`), h('span', { class: 'grow' }), h('button', { class: 'btn sm danger', onClick: () => { g.steps.splice(i, 1); paintSteps(); } }, 'حذف')),
        h('div', { class: 'row' }, h('div', {}, h('label', {}, 'شماره‌ی مرحله در راهنما'), h('input', { type: 'number', min: 1, value: s.n, style: 'width:110px', onInput: (e) => (s.n = Number(e.target.value)) }))),
        h('label', {}, 'آدرس صفحه‌ی عمومی سامانه (بدون نیاز به ورود)'), h('input', { type: 'url', dir: 'ltr', value: s.url, onInput: (e) => (s.url = e.target.value.trim()) }),
        h('label', {}, 'توضیح عکس (alt)'), h('input', { type: 'text', value: s.alt, onInput: (e) => (s.alt = e.target.value) }),
        h('details', {}, h('summary', {}, 'پیشرفته'), h('label', {}, 'منتظر بمان تا این عنصر دیده شود (CSS)'), h('input', { type: 'text', dir: 'ltr', value: s.waitFor ?? 'body', onInput: (e) => (s.waitFor = e.target.value) })))));
    };
    paintSteps();
    main.append(h('div', { class: 'card col' }, h('h3', {}, `${code} — ${g._title ?? ''}`), h('div', { class: 'row' }, h('input', { type: 'checkbox', id: 'en', checked: g.enabled !== false, onChange: (e) => (g.enabled = e.target.checked) }), h('label', { for: 'en', style: 'margin:0' }, 'در عکس‌گیری گروهی شرکت کند')),
      h('div', { class: 'banner info' }, 'فقط صفحه‌هایی که بدون ورود (لاگین، کپچا، پیامک) باز می‌شوند. عکس‌های مرحله‌های پشت ورود را از خودتان بارگذاری کنید. رقم‌های بلند و فیلدها خودکار تار می‌شوند.')),
      stepsBox, h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => { g.steps.push({ n: (g.steps.at(-1)?.n ?? 0) + 1, url: 'https://', alt: '', waitFor: 'body' }); paintSteps(); } }, '➕ افزودن مرحله'),
        h('button', { class: 'btn primary', onClick: async () => { try { const r = await api('PUT', `/api/targets/${code}`, { guide: g }); guides[code] = g; paintList(); toast('ذخیره شد ✓', { kind: 'okk', seconds: 5, action: { label: 'بازگردانی', run: () => undo(r.snapshotId) } }); } catch (e) { errToast(e); } } }, '💾 ذخیره'),
        h('button', { class: 'btn good', onClick: async () => { if (!guides[code]) return toast('اول ذخیره کنید', { seconds: 3 }); await runJobUI({ script: 'shoot', params: { code } }); } }, '📸 همین راهنما را عکس بگیر'),
        h('a', { class: 'btn', href: `#/item/guides/${code}/steps` }, 'رفتن به انتخاب عکس‌ها ←')));
  };
  const addSel = h('input', { type: 'text', list: 'allcodes', placeholder: 'کد راهنمای تازه…', dir: 'ltr' });
  view.append(h('h1', {}, 'عکس خودکار از سامانه‌ها'), h('p', { class: 'muted' }, 'آدرس هر مرحله را مشخص می‌کنید؛ داشبورد با مرورگر عکس پیش‌نویس می‌گیرد. بعد در صفحه‌ی هر راهنما، عکس مناسب را برای هر مرحله انتخاب می‌کنید.'),
    h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => runJobUI({ script: 'targets' }) }, '🧩 ساخت فهرست از متن راهنماها'), h('button', { class: 'btn', onClick: async () => { if (await confirmBox('عکس‌گیری همه', 'از همه‌ی سامانه‌های فعال عکس گرفته می‌شود و چند دقیقه طول می‌کشد. ادامه؟', 'شروع')) runJobUI({ script: 'shoot', params: { all: true } }); } }, '📸 همه‌ی راهنماها')),
    h('div', { class: 'grid', style: 'grid-template-columns:minmax(220px,300px) 1fr;margin-top:1rem' }, h('div', { class: 'col' }, search, list, addSel, h('datalist', { id: 'allcodes' }, allCodes.map((x) => h('option', { value: x }))), h('button', { class: 'btn sm', onClick: () => { const c = addSel.value.trim().toUpperCase(); if (/^[A-Z]{2,5}-\d{3}$/.test(c)) open(c); else toast('کد درست نیست (مثل TAX-011)', { seconds: 3 }); } }, '➕ هدف تازه')), main));
  paintList(); if (sel && guides[sel]) open(sel); else main.append(h('div', { class: 'empty' }, 'یک راهنما را از فهرست کنار انتخاب کنید.'));
}
