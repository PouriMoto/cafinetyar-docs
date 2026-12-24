// چک‌لیست آزمایش داخل «کارهای من»: نتیجه روی همین کامپیوتر ذخیره و به‌صورت گزارش خروجی داده می‌شود.
import { h, api, toast, errToast, fa, copy } from './lib.js';
import { CHECKLIST } from './checklist-data.js';
import { state } from './app.js';

const LABEL = { ok: 'درست', bad: 'خطا دارد', skip: 'انجام نشد' };

export async function checklistPane(body) {
  const { results } = await api('GET', '/api/checklist');
  const all = CHECKLIST.flatMap(([, items]) => items);
  const count = h('b', {}), out = h('textarea', { rows: 10, hidden: true, readonly: true, 'aria-label': 'متن گزارش' });
  const tally = () => { const n = (s) => fa(all.filter(([id]) => results[id]?.s === s).length); count.textContent = `از ${fa(all.length)} مورد: ${n('ok')} درست، ${n('bad')} خطا، ${n('skip')} انجام‌نشده`; };
  let timer, chain = Promise.resolve();
  const flush = () => { clearTimeout(timer); chain = chain.then(() => api('PUT', '/api/checklist', { results })).catch(errToast); return chain; };
  const save = () => { tally(); clearTimeout(timer); timer = setTimeout(flush, 500); };

  const report = async () => {
    await flush();
    const { errors } = await api('POST', '/api/checklist/report');
    const lines = ['# گزارش آزمایش داشبورد', `داشبورد ${state.me.version} · سایت ${state.me.project} · ${new Date().toISOString()}`, `دستگاه: ${navigator.userAgent} · پهنا ${innerWidth}`, ''];
    for (const [title, items] of CHECKLIST) {
      lines.push(`## ${title}`);
      for (const [id, task] of items) { const r = results[id] ?? {}; lines.push(`- [${id}] ${LABEL[r.s] ?? 'بررسی نشده'} — ${task}${r.note ? `\n  توضیح: ${r.note}` : ''}`); }
    }
    lines.push('', '## خطاها و پیام‌های اخیر', ...(errors.length ? errors : ['موردی ثبت نشده']));
    return lines.join('\n');
  };

  body.append(h('div', { class: 'banner info' }, 'برای هر مورد نتیجه را بزنید و اگر خطا بود بنویسید چه دیدید. آخر کار «کپی گزارش» را بزنید و در چت بچسبانید. رمز، کد ملی یا توکن ننویسید.'), count);
  for (const [title, items] of CHECKLIST) {
    body.append(h('h3', {}, title), ...items.map(([id, task, expect]) => {
      const note = h('textarea', { rows: 2, placeholder: 'چه دیدید؟', 'aria-label': `توضیح ${id}`, onInput: (e) => { results[id] = { ...results[id], note: e.target.value }; save(); } });
      note.value = results[id]?.note ?? '';
      const btns = Object.entries(LABEL).map(([k, l]) => h('button', { type: 'button', class: `btn sm${results[id]?.s === k ? ' primary' : ''}`, 'aria-pressed': String(results[id]?.s === k), onClick: (e) => {
        results[id] = { ...results[id], s: k }; btns.forEach((b) => { const on = b === e.currentTarget; b.classList.toggle('primary', on); b.setAttribute('aria-pressed', String(on)); }); save();
      } }, l));
      return h('div', { class: 'card col' }, h('b', {}, task), h('span', { class: 'muted small' }, `نتیجه‌ی درست: ${expect}`), h('div', { class: 'row' }, btns), note);
    }));
  }
  const show = (t) => { out.value = t; out.hidden = false; };
  body.append(h('div', { class: 'row', style: 'margin:1rem 0' },
    h('button', { class: 'btn primary', onClick: async () => { try { const t = await report(); show(t); copy(t); } catch (e) { errToast(e); } } }, 'کپی گزارش'),
    h('button', { class: 'btn', onClick: async () => { try { const t = await report(); show(t); const a = h('a', { href: URL.createObjectURL(new Blob([t], { type: 'text/markdown' })), download: 'dashboard-test-report.md' }); a.click(); toast('فایل گزارش دانلود شد', { seconds: 3 }); } catch (e) { errToast(e); } } }, 'دانلود فایل')), out);
  tally();
}
