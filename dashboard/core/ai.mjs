// کمک هوش مصنوعی: ساخت پرامپت، تماس با سرویس (یا کپی/چسباندن دستی) و خواندن پاسخ
import { getSettings, getSecrets } from './store.mjs';
import { httpError } from './util.mjs';

export const DEFAULT_SYSTEM = `تو ویراستار فارسی سایت «کافی‌نت‌یار» هستی؛ راهنمای انجام کارهای اینترنتی برای مردم.
قواعد:
- خطاب به خود کاربر بنویس، ساده و کوتاه. درباره‌ی «مشتری» یا «اپراتور کافینت» ننویس.
- هیچ قیمت، تعرفه، مهلت، مبلغ، شماره یا آدرسی از خودت نساز. اگر از درستی چیزی مطمئن نیستی، کنارش بنویس (نیاز به بررسی).
- ساختار متن: تیترها با ##، مرحله‌ها به شکل فهرست شماره‌دار زیر تیتر «## مراحل انجام کار».
- لینک‌های داخلی موجود مثل [متن](../TAX-011) و بلوک‌های ::: را نگه دار.
- خدمات حضوری فقط در بندرعباس است.`;

const MODES = {
  enrich: 'متن زیر را غنی کن: توضیح‌های کم، مدارک لازم، خطاهای رایج و نکته‌ها را کامل کن. اطلاعات درست موجود را حذف نکن.',
  rewrite: 'متن زیر را روان، کوتاه و کاربرمحور بازنویسی کن بدون اینکه معنا یا ترتیب مرحله‌ها عوض شود.',
  create: 'برای موضوع زیر یک پیش‌نویس کامل بنویس.',
  faq: 'فقط با توجه به متن همین صفحه، ۴ تا ۷ پرسش متداول کاربر را با پاسخ کوتاه بساز. چیزی که در متن نیست اضافه نکن.',
  meta: 'فقط با توجه به متن همین صفحه، عنوان سئو، توضیح کوتاه و پاسخ کوتاه بالای صفحه را بساز.',
  audit: 'کل فایل زیر (اطلاعات بالای فایل و متن) را بررسی کن: تناقض، لحن خطاب به اپراتور، جای خالی، تکرار، ادعای بدون منبع. در report هر ایراد را یک جمله بنویس و نسخه‌ی اصلاح‌شده‌ی هر بخش را بده.',
};
const SHAPE = {
  title: '"title": ""', seoTitle: '"seoTitle": "حداکثر ۷۰ نویسه"', description: '"description": "حداکثر ۱۶۰ نویسه"',
  quickAnswer: '"quickAnswer": "یک تا سه جمله، حداکثر ۳۵۰ نویسه"', body: '"body": "متن کامل مارک‌داون"', faq: '"faq": [{"q": "", "a": ""}]', report: '"report": ["ایراد"]',
};
const KEYS = { faq: ['faq'], meta: ['seoTitle', 'description', 'quickAnswer'], audit: ['report', 'title', 'seoTitle', 'description', 'quickAnswer', 'faq', 'body'] };
const keysOf = (mode) => KEYS[mode] ?? ['title', 'description', 'quickAnswer', 'body', 'faq'];

export function buildPrompt({ mode, type, title, category, current, notes, keepSteps, file }) {
  if (!MODES[mode]) throw httpError(400, 'نوع درخواست نامعتبر است');
  const kind = { guides: 'راهنمای انجام کار', articles: 'مقاله‌ی آموزشی', laws: 'توضیح ساده‌ی قانون' }[type] ?? 'متن';
  const system = getSettings().ai.systemPrompt.trim() || DEFAULT_SYSTEM;
  const keys = keysOf(mode);
  const user = [
    `${MODES[mode]}\nنوع: ${kind}\nعنوان: ${title}${category ? `\nدسته: ${category}` : ''}`,
    notes ? `توضیح و منبع من:\n${notes}` : '',
    keepSteps && keys.includes('body') ? `مهم: دقیقاً ${keepSteps} مرحله‌ی شماره‌دار با همان ترتیب نگه دار (هر مرحله عکس یا نکته دارد).` : '',
    keys.includes('body') ? 'مهم: در body هیچ بخش «پرسش‌های متداول» ننویس. پرسش‌ها جدا ذخیره می‌شوند و فقط در کلید faq می‌آیند.' : '',
    mode === 'audit' && file ? `کل فایل:\n<<<\n${file}\n>>>` : current ? `متن فعلی:\n<<<\n${JSON.stringify(current, null, 1)}\n>>>` : '',
    `پاسخ را فقط به شکل یک JSON معتبر داخل بلوک کد بده، با این کلیدها:\n{${keys.map((k) => SHAPE[k]).join(', ')}}`,
  ].filter(Boolean).join('\n\n');
  return { system, user };
}

// بخش «پرسش‌های متداول» را از متن جدا می‌کند (پرسش‌ها جای خودشان را در اطلاعات صفحه دارند)
export function splitFaq(body) {
  const out = [], faq = [];
  let level = 0, cur = null;
  for (const line of String(body ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (level && h && h[1].length <= level) { level = 0; cur = null; }
    if (!level && h && /(پرسش|سؤال|سوال)[^\n]*(متداول|پرتکرار|رایج)|^FAQ/i.test(h[2])) { level = h[1].length; continue; }
    if (!level) { out.push(line); continue; }
    const q = h?.[2] ?? /^\*\*(.+?[؟?])\*\*\s*$/.exec(line.trim())?.[1];
    if (q) { cur = { q: q.replace(/\*\*/g, '').trim(), a: '' }; faq.push(cur); } else if (cur && line.trim()) cur.a = `${cur.a} ${line.trim()}`.trim();
  }
  return { body: out.join('\n').replace(/\n{3,}/g, '\n\n').trim(), faq: faq.filter((x) => x.q && x.a) };
}

export function parseAnswer(answer, mode = 'enrich') {
  const s = String(answer ?? '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  let r;
  try { r = JSON.parse(s.slice(a, b + 1)); } catch { throw httpError(422, 'پاسخ هوش مصنوعی JSON درست نیست. از آن بخواهید «فقط همان JSON را کامل و معتبر» دوباره بدهد.'); }
  const keys = keysOf(mode);
  if (keys.includes('body') && mode !== 'audit' && (typeof r?.body !== 'string' || !r.body.trim())) throw httpError(422, 'در پاسخ، متن (body) پیدا نشد');
  if (!keys.some((k) => r?.[k]?.length)) throw httpError(422, 'پاسخ خالی است یا کلیدهای خواسته‌شده را ندارد');
  if (typeof r.body === 'string') { const x = splitFaq(r.body); r.body = x.body; if (!r.faq?.length && x.faq.length) r.faq = x.faq; }
  return r;
}

export async function generate(prompt, mode) {
  const { provider, model, baseUrl } = getSettings().ai;
  const key = getSecrets().aiKey;
  if (provider === 'manual') throw httpError(400, 'روش «دستی» انتخاب شده؛ پرامپت را کپی کنید یا در تنظیمات کلید API بگذارید');
  if (!key) throw httpError(400, 'کلید API در «تنظیمات» ثبت نشده');
  const claude = provider === 'anthropic';
  const base = (baseUrl || (claude ? 'https://api.anthropic.com/v1' : '')).replace(/\/$/, '');
  if (!base || !model && !claude) throw httpError(400, 'آدرس سرویس و نام مدل را در تنظیمات کامل کنید');
  let res;
  try {
    res = await fetch(`${base}${claude ? '/messages' : '/chat/completions'}`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(240_000),
      headers: { 'content-type': 'application/json', ...(claude ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : { authorization: `Bearer ${key}` }) },
      body: JSON.stringify(claude ? { model: model || 'claude-sonnet-5-6', max_tokens: 16000, system: prompt.system, messages: [{ role: 'user', content: prompt.user }] }
        : { model, messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }] }),
    });
  } catch (e) { throw httpError(502, `به سرویس هوش مصنوعی وصل نشد (${e.name === 'TimeoutError' ? 'زمان تمام شد' : 'اینترنت یا آدرس سرویس را بررسی کنید'})`); }
  const j = await res.json().catch(() => null);
  if (!res.ok) throw httpError(502, `سرویس هوش مصنوعی خطا داد (${res.status}): ${String(j?.error?.message ?? '').slice(0, 200)}`);
  if (j?.stop_reason === 'max_tokens' || j?.choices?.[0]?.finish_reason === 'length') throw httpError(502, 'پاسخ ناقص ماند (متن خیلی بلند است)');
  const out = claude ? (j?.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('') : j?.choices?.[0]?.message?.content;
  return { result: mode === 'raw' ? out : parseAnswer(out, mode), provider, model: model || 'claude-sonnet-5-6' };
}
