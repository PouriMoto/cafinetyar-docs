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
  enrich: 'متن زیر را غنی کن: توضیح‌های کم، مدارک لازم، خطاهای رایج، نکته‌ها و پرسش‌های متداول را کامل کن. اطلاعات درست موجود را حذف نکن.',
  rewrite: 'متن زیر را روان، کوتاه و کاربرمحور بازنویسی کن بدون اینکه معنا یا ترتیب مرحله‌ها عوض شود.',
  create: 'برای موضوع زیر یک پیش‌نویس کامل بنویس.',
};

export function buildPrompt({ mode, type, title, category, current, notes, keepSteps }) {
  if (!MODES[mode]) throw httpError(400, 'نوع درخواست نامعتبر است');
  const kind = { guides: 'راهنمای انجام کار', articles: 'مقاله‌ی آموزشی', laws: 'توضیح ساده‌ی قانون' }[type] ?? 'متن';
  const system = getSettings().ai.systemPrompt.trim() || DEFAULT_SYSTEM;
  const user = [
    `${MODES[mode]}\nنوع: ${kind}\nعنوان: ${title}${category ? `\nدسته: ${category}` : ''}`,
    notes ? `توضیح و منبع من:\n${notes}` : '',
    keepSteps ? `مهم: دقیقاً ${keepSteps} مرحله‌ی شماره‌دار با همان ترتیب نگه دار (هر مرحله عکس یا نکته دارد).` : '',
    current ? `متن فعلی:\n<<<\n${JSON.stringify(current, null, 1)}\n>>>` : '',
    'پاسخ را فقط به شکل یک JSON معتبر داخل بلوک کد بده، با این کلیدها:\n{"title": "", "description": "حداکثر ۱۶۰ نویسه", "quickAnswer": "یک تا سه جمله، حداکثر ۳۵۰ نویسه", "body": "متن کامل مارک‌داون", "faq": [{"q": "", "a": ""}]}',
  ].filter(Boolean).join('\n\n');
  return { system, user };
}

export function parseAnswer(answer) {
  const s = String(answer ?? '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  let r;
  try { r = JSON.parse(s.slice(a, b + 1)); } catch { throw httpError(422, 'پاسخ هوش مصنوعی JSON درست نیست. از آن بخواهید «فقط همان JSON را کامل و معتبر» دوباره بدهد.'); }
  if (!r || typeof r.body !== 'string' || !r.body.trim()) throw httpError(422, 'در پاسخ، متن (body) پیدا نشد');
  return r;
}

export async function generate(prompt) {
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
  return { result: parseAnswer(out), provider, model: model || 'claude-sonnet-5-6' };
}
