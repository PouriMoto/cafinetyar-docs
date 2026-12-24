// مورد تازه و واردکردن، کمک هوش مصنوعی، لینک داخلی و پنل ترمینال
import { h, clear, api, toast, errToast, modal, confirmBox, fa, copy } from './lib.js';
import { state, loadItems, undo } from './app.js';

const meta = () => api('GET', '/api/studio/meta');
const KIND = { guides: 'راهنما', articles: 'مقاله', laws: 'قانون' };
const done = (r, text) => toast(text, { kind: 'okk', seconds: 6, action: r.snapshotId ? { label: 'بازگردانی', run: () => undo(r.snapshotId) } : null });

// ---------- مورد تازه / واردکردن فایل قدیمی / ساخت کامل با هوش مصنوعی ----------
export async function newItemDialog(type) {
  const m = await meta();
  modal(`${KIND[type]} تازه`, (box, close) => {
    const title = h('input', { type: 'text', placeholder: 'عنوان' });
    const cats = type === 'laws' ? m.lawGroups : m.categories;
    const cat = h('select', {}, h('option', { value: '' }, '— انتخاب دسته —'), cats.map((c) => h('option', { value: c.slug }, c.title)));
    const md = h('textarea', { rows: 8, dir: 'auto', placeholder: 'اختیاری: متن یا کل فایل .md قدیمی را اینجا بچسبانید' });
    const file = h('input', { type: 'file', accept: '.md,.txt', 'aria-label': 'فایل قدیمی', onChange: async (e) => { const f = e.target.files[0]; if (f) md.value = await f.text(); } });
    const out = h('div', { class: 'col' });
    const create = async () => {
      try {
        const r = await api('POST', '/api/studio/create', { type, title: title.value, category: cat.value, markdown: md.value });
        await loadItems(); close(); done(r, `${r.code} ساخته شد ✓`);
        if (r.notes.length) modal('چه چیزهایی اصلاح شد', (b) => b.append(h('ul', {}, r.notes.map((n) => h('li', {}, n)))));
        location.hash = `#/item/${type}/${r.code}/edit`;
      } catch (e) { errToast(e); }
    };
    box.append(h('label', {}, 'عنوان'), title, h('label', {}, type === 'laws' ? 'گروه' : 'دسته'), cat,
      h('label', {}, 'فایل قدیمی (مثلاً از پوشه‌ی drafts)'), file, md,
      h('p', { class: 'hint' }, 'اگر خالی بماند یک قالب آماده ساخته می‌شود. فیلدهای ناقص فایل قدیمی خودکار کامل می‌شوند.'), out,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onClick: create }, 'ساختن'),
        h('button', { class: 'btn', onClick: () => { if (title.value.trim().length < 3) return toast('اول عنوان را بنویسید', { seconds: 3 }); aiDialog({ type, title: title.value, category: cat.value, mode: 'create', notes: md.value, onResult: (r) => { md.value = `---\n${Object.entries({ title: r.title || title.value, description: r.description, quickAnswer: r.quickAnswer, faq: r.faq }).filter(([, v]) => v).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n')}\n---\n\n${r.body}`; clear(out).append(h('div', { class: 'banner ok' }, 'متن هوش مصنوعی در کادر بالا گذاشته شد. بخوانید و «ساختن» را بزنید.')); } }); } }, '✨ ساخت کامل با هوش مصنوعی')));
  });
}

// ---------- هوش مصنوعی ----------
export async function aiDialog({ type, code, title, category, mode = 'enrich', notes = '', onResult }) {
  const m = await meta();
  const manual = m.ai.provider === 'manual' || !m.ai.keySet;
  modal('✨ کمک هوش مصنوعی', (box, close) => {
    const sel = h('select', {}, (code ? [['enrich', 'غنی‌سازی (کامل‌تر کردن)'], ['rewrite', 'بازنویسی روان']] : [['create', 'ساخت کامل']]).map(([v, l]) => h('option', { value: v, selected: v === mode }, l)));
    const extra = h('textarea', { rows: 4, placeholder: 'توضیح، نکته‌های خودتان یا متن منبع رسمی (هرچه بیشتر بدهید، خطا کمتر می‌شود)' }); extra.value = notes;
    const res = h('div', { class: 'col' });
    const req = () => ({ type, code, title, category, mode: sel.value, notes: extra.value });
    const preview = (r) => {
      const bodyBox = h('textarea', { rows: 16 }); bodyBox.value = r.body;
      const apply = async (force) => {
        try {
          const x = await api('POST', `/api/item/${type}/${code}/ai-apply`, { result: { ...r, body: bodyBox.value }, force });
          close(); await loadItems(); done(x, 'اعمال شد؛ وضعیت «پیش‌نویس» شد تا بازبینی کنید'); onResult?.(r);
        } catch (e) {
          if (e.status === 409 && !force && await confirmBox('هشدار', `${e.message} با این حال اعمال شود؟`, 'اعمال کن', true)) return apply(true);
          if (e.status !== 409) errToast(e);
        }
      };
      clear(res).append(h('div', { class: 'banner' }, '⚠️ هوش مصنوعی ممکن است مرحله، آدرس یا قانون نادرست بسازد. پیش از تأیید با منبع رسمی تطبیق دهید.'),
        r.title ? h('p', {}, h('b', {}, 'عنوان: '), r.title) : null, r.quickAnswer ? h('p', {}, h('b', {}, 'پاسخ کوتاه: '), r.quickAnswer) : null,
        h('label', {}, `متن پیشنهادی (قابل ویرایش) · ${fa((r.faq ?? []).length)} پرسش`), bodyBox,
        h('button', { class: 'btn primary', onClick: () => { if (code) return apply(false); onResult?.({ ...r, body: bodyBox.value }); close(); } }, code ? 'اعمال روی این صفحه' : 'استفاده از این متن'));
    };
    const busy = (btn, f) => async () => { btn.disabled = true; try { await f(); } catch (e) { errToast(e); } finally { btn.disabled = false; } };
    const send = h('button', { class: 'btn primary' }, '🚀 ارسال به هوش مصنوعی');
    send.onclick = busy(send, async () => { clear(res).append(h('div', { class: 'row' }, h('span', { class: 'spin' }), 'در حال ساخت متن… (تا چند دقیقه)')); try { preview((await api('POST', '/api/ai/generate', req())).result); } catch (e) { clear(res); throw e; } });
    const paste = h('textarea', { rows: 6, dir: 'auto', placeholder: 'پاسخ هوش مصنوعی را اینجا بچسبانید' });
    box.append(h('label', {}, 'کار'), sel, h('label', {}, 'توضیح و منبع'), extra,
      manual ? h('div', { class: 'col' }, h('div', { class: 'banner info' }, 'بدون کلید API: ۱) پرامپت را کپی کنید. ۲) در هر چت هوش مصنوعی بچسبانید. ۳) پاسخ را اینجا برگردانید.'),
        h('button', { class: 'btn', onClick: async () => { try { const p = await api('POST', '/api/ai/prompt', req()); copy(`${p.system}\n\n${p.user}`); } catch (e) { errToast(e); } } }, '📋 کپی پرامپت'), paste,
        h('button', { class: 'btn primary', onClick: async () => { try { preview((await api('POST', '/api/ai/parse', { text: paste.value, mode: sel.value })).result); } catch (e) { errToast(e); } } }, 'بررسی پاسخ'))
        : h('div', { class: 'row' }, send, h('span', { class: 'muted small' }, `${m.ai.provider} · متن همین صفحه به سرویس فرستاده می‌شود و ممکن است هزینه داشته باشد.`)),
      res);
  });
}

// ---------- هوش مصنوعی برای بخش‌های مشخص (پرسش‌ها، سئو، بررسی کل فایل) ----------
const PART = { seoTitle: 'عنوان تگ سئو', description: 'توضیح کوتاه', quickAnswer: 'پاسخ کوتاه بالای صفحه', faq: 'پرسش‌های متداول', title: 'عنوان', body: 'متن صفحه' };
const PARTS = { faq: ['faq'], meta: ['seoTitle', 'description', 'quickAnswer'], audit: ['title', 'seoTitle', 'description', 'quickAnswer', 'faq', 'body'] };
const HEAD = { faq: '✨ ساخت پرسش‌های متداول', meta: '✨ عنوان سئو، توضیح و پاسخ کوتاه', audit: '🔎 بررسی کل فایل با هوش مصنوعی' };

export async function aiParts({ type, code, title, category, mode, onResult }) {
  const m = await meta();
  const manual = m.ai.provider === 'manual' || !m.ai.keySet;
  modal(HEAD[mode], (box, close) => {
    const notes = h('textarea', { rows: 3, placeholder: 'اختیاری: نکته یا متن منبع رسمی' });
    const res = h('div', { class: 'col' });
    const req = () => ({ type, code, title, category, mode, notes: notes.value });
    const preview = (r) => {
      const picks = {};
      const rows = PARTS[mode].filter((k) => r[k]?.length).map((k) => {
        const area = h('textarea', { rows: k === 'body' ? 14 : k === 'faq' ? 10 : 3, 'aria-label': PART[k] });
        area.value = k === 'faq' ? r.faq.map((x) => `${x.q}\n${x.a}`).join('\n\n') : r[k];
        // متن و عنوان فقط با انتخاب خود شما عوض می‌شوند
        const on = h('input', { type: 'checkbox', checked: mode !== 'audit' || !['body', 'title'].includes(k), id: `pick_${k}` });
        picks[k] = { on, area };
        return h('div', { class: 'card col' }, h('div', { class: 'row' }, on, h('label', { for: `pick_${k}`, style: 'margin:0' }, PART[k])), area);
      });
      const apply = async (force) => {
        const result = {};
        for (const [k, p] of Object.entries(picks)) if (p.on.checked) result[k] = k === 'faq'
          ? p.area.value.split(/\n\s*\n/).map((t) => { const [q, ...a] = t.trim().split('\n'); return { q, a: a.join(' ') }; }).filter((x) => x.q && x.a) : p.area.value;
        if (!Object.keys(result).length) return toast('دست‌کم یک بخش را انتخاب کنید', { seconds: 3 });
        try {
          const x = await api('POST', `/api/item/${type}/${code}/ai-apply`, { result, force });
          close(); await loadItems(); done(x, 'اعمال شد؛ وضعیت «پیش‌نویس» شد تا بازبینی کنید'); onResult?.();
        } catch (e) {
          if (e.status === 409 && !force && await confirmBox('هشدار', `${e.message} با این حال اعمال شود؟`, 'اعمال کن', true)) return apply(true);
          if (e.status !== 409) errToast(e);
        }
      };
      clear(res).append(...[
        r.report?.length ? h('div', { class: 'banner' }, h('b', {}, 'ایرادهای پیدا شده:'), h('ul', {}, r.report.map((t) => h('li', {}, t)))) : null,
        h('p', { class: 'hint' }, 'هر متن را می‌توانید ویرایش کنید. فقط موارد تیک‌خورده ذخیره می‌شوند.'), ...rows,
        h('div', { class: 'actions' }, h('button', { class: 'btn primary', onClick: () => apply(false) }, 'ذخیره‌ی موارد تیک‌خورده'))].filter(Boolean));
    };
    const send = h('button', { class: 'btn primary' }, '🚀 ارسال به هوش مصنوعی');
    send.onclick = async () => { send.disabled = true; clear(res).append(h('div', { class: 'row' }, h('span', { class: 'spin' }), 'در حال ساخت…')); try { preview((await api('POST', '/api/ai/generate', req())).result); } catch (e) { clear(res); errToast(e); } finally { send.disabled = false; } };
    const paste = h('textarea', { rows: 5, dir: 'auto', placeholder: 'پاسخ هوش مصنوعی را اینجا بچسبانید' });
    box.append(h('label', {}, 'توضیح و منبع'), notes,
      manual ? h('div', { class: 'col' }, h('div', { class: 'banner info' }, '۱) کپی پرامپت ۲) در چت هوش مصنوعی بچسبانید ۳) پاسخ را اینجا برگردانید.'),
        h('div', { class: 'actions' }, h('button', { class: 'btn good', onClick: async () => { try { const p = await api('POST', '/api/ai/prompt', req()); copy(`${p.system}\n\n${p.user}`); } catch (e) { errToast(e); } } }, '📋 کپی پرامپت')), paste,
        h('div', { class: 'actions' }, h('button', { class: 'btn primary', onClick: async () => { try { preview((await api('POST', '/api/ai/parse', { text: paste.value, mode })).result); } catch (e) { errToast(e); } } }, 'بررسی پاسخ')))
        : h('div', { class: 'actions' }, send),
      res);
  });
}

// ---------- لینک داخلی ----------
export function linkButton(area, onChange) {
  return h('button', { type: 'button', class: 'btn sm', onClick: () => {
    const start = area.selectionStart, end = area.selectionEnd, picked = area.value.slice(start, end);
    modal('لینک داخلی', (box, close) => {
      const q = h('input', { type: 'search', placeholder: 'جستجو: کد یا عنوان' });
      const tsel = h('select', {}, Object.entries(KIND).map(([v, l]) => h('option', { value: v }, l)));
      const list = h('div', { class: 'col', style: 'max-height:45vh;overflow:auto' });
      const paint = () => {
        const t = q.value.trim().toUpperCase();
        clear(list).append(...state.items.filter((i) => i.type === tsel.value && (!t || `${i.code} ${i.title}`.toUpperCase().includes(t))).slice(0, 40).map((i) => h('button', { class: 'btn sm', style: 'justify-content:flex-start', onClick: () => {
          const label = (picked || i.title.split('؛')[0]).replace(/[\[\]]/g, '');
          const url = i.type === 'articles' ? `../a/${i.slug}` : `../${i.code}`;
          area.value = `${area.value.slice(0, start)}[${label}](${url})${area.value.slice(end)}`;
          onChange?.(); close(); area.focus();
        } }, `${i.code} — ${i.title}`)));
      };
      q.addEventListener('input', paint); tsel.addEventListener('change', paint);
      box.append(tsel, q, list, h('p', { class: 'hint' }, 'اگر بخش «قوانین» یا «مقاله‌ها» در سایت خاموش باشد، لینک آن‌ها به متن ساده تبدیل می‌شود. بعد از انتخاب، «ذخیره» را بزنید.'));
      paint();
    });
  } }, '🔗 لینک داخلی');
}

// ---------- پنل ترمینال (فقط نمایش و کپی؛ چیزی اجرا نمی‌شود) ----------
const commands = (code) => [
  ['تأیید راهنما (جای کد را عوض کنید)', [[`npm run quality -- set ${code} verified-text`, '🟡 تأیید متن'], [`npm run quality -- set ${code} verified-visual`, '🟢 تأیید تصویر'], [`npm run quality -- set ${code} draft`, '🔴 برگشت به پیش‌نویس'], ['npm run quality -- --list', 'فهرست هر وضعیت']]],
  ['وقتی خطا دیدید', [['npm run validate -- --warn', 'خطا و هشدار همه‌ی راهنماها'], ['npm run build', 'ساخت سایت؛ خطای فایل خراب اینجا دیده می‌شود'], ['npm install', 'بعد از گرفتن نسخه‌ی تازه'], ['npm run dashboard:test', 'آزمون داشبورد'], ['node -v', 'نسخه‌ی Node (۲۰.۹ یا بالاتر)']]],
  ['روزمره', [['npm run dashboard', 'روشن کردن داشبورد'], ['npm run dev', 'پیش‌نمایش سایت'], [`npm run steps -- ${code}`, 'مرحله‌های یک راهنما'], ['npm run tone -- --list', 'راهنماهای هنوز اپراتوری'], ['npm run preflight', 'بررسی پیش از انتشار'], ['npm run features -- on laws', 'روشن کردن بخش قوانین'], ['npm run features -- on articles', 'روشن کردن بخش مقاله‌ها']]],
];
export function terminalButton() {
  return h('button', { class: 'btn term-btn', title: 'دستورهای ترمینال', onClick: () => {
    const code = /#\/(?:item\/guides|capture)\/([A-Z]+-\d+)/.exec(location.hash)?.[1] ?? 'TAX-011';
    modal('⌨️ ترمینال (برای دیدن و کپی)', (box) => {
      const log = h('pre', { class: 'out', dir: 'ltr' }, 'در حال خواندن…');
      box.append(h('p', { class: 'hint' }, 'در ویندوز: پوشه‌ی پروژه را باز کنید، در نوار آدرس بنویسید cmd و Enter بزنید، دستور را بچسبانید. دستورهای تأیید، بررسی‌های داشبورد را دور می‌زنند.'),
        ...commands(code).map(([t, list]) => h('div', { class: 'col' }, h('h3', {}, t), list.map(([c, what]) => h('div', { class: 'row' }, h('code', { dir: 'ltr', class: 'grow' }, c), h('span', { class: 'muted small' }, what), h('button', { class: 'btn sm', onClick: () => copy(c) }, 'کپی'))))),
        h('h3', {}, 'آخرین کارهای اجراشده در داشبورد'), log, h('button', { class: 'btn sm', onClick: () => copy(log.textContent) }, '📋 کپی برای رفع مشکل'));
      api('GET', '/api/commands').then((d) => { log.textContent = d.jobs.map((j) => `$ npm run ${j.script ?? j.label}\n[${j.status}] ${j.summary ?? ''}`).join('\n\n') || 'هنوز کاری اجرا نشده.'; }).catch((e) => { log.textContent = e.message; });
    });
  } }, '⌨️');
}
