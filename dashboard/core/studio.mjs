// ساخت مورد تازه، واردکردن فایل‌های قدیمی و کمک هوش مصنوعی
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, config } from './store.mjs';
import { httpError, inside, toPosix, readJson, writeAtomic } from './util.mjs';
import * as content from './content.mjs';
import * as snaps from './snapshots.mjs';
import * as A from '../adapters/cafinetyar/index.mjs';

const { yaml } = A.loaders(ROOT);
const data = (f, d) => readJson(path.join(ROOT, 'src', 'data', f), d);
export const meta = () => ({ categories: data('categories.json', []).map((c) => ({ slug: c.slug, title: c.title })), lawGroups: data('law-groups.json', []).map((g) => ({ slug: g.key, title: g.title })), features: data('site.json', {}).features ?? {} });

const text = (v, max) => (v == null ? '' : String(v instanceof Date ? v.toISOString().slice(0, 10) : v).trim().slice(0, max));
const strList = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,،]/) : []).map((x) => String(x ?? '').trim()).filter(Boolean);
const pairs = (v, a, b) => (Array.isArray(v) ? v : []).filter((x) => x?.[a] && x?.[b]).map((x) => ({ [a]: String(x[a]), [b]: String(x[b]) }));

function nextCode(type, key) {
  const list = content.listItems(type);
  let prefix;
  if (type === 'guides') prefix = list.find((i) => i.category === key)?.code.split('-')[0] ?? String(key).slice(0, 3).toUpperCase();
  else prefix = `${type === 'laws' ? 'LAW' : 'ART'}-${String(key || 'GEN').slice(0, 3).toUpperCase()}`;
  let n = Math.max(0, ...list.filter((i) => i.code.startsWith(`${prefix}-`)).map((i) => Number(i.code.split('-').pop()) || 0));
  let code; do code = `${prefix}-${String(++n).padStart(3, '0')}`; while (content.hasCode(type, code));
  return code;
}

export function parseMarkdown(raw) {
  const s = String(raw ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(s);
  if (!m) return { fm: {}, body: s, notes: s ? ['بخش --- اطلاعات --- نداشت؛ ساخته شد.'] : [] };
  try { const fm = yaml.load(m[1], { schema: yaml.JSON_SCHEMA }); return { fm: fm && typeof fm === 'object' ? fm : {}, body: m[2], notes: [] }; } catch {
    const fm = {};
    for (const l of m[1].split('\n')) { const kv = /^([A-Za-z]+):\s*(.*)$/.exec(l); if (kv && kv[2]) fm[kv[1]] = kv[2].replace(/^["']|["']$/g, ''); }
    return { fm, body: m[2], notes: ['ساختار اطلاعات بالای فایل خراب بود؛ فقط خط‌های ساده خوانده شد.'] };
  }
}

// هر فایل قدیمی را به شکلی درمی‌آورد که سایت بدون خطا ساخته شود
export function normalize(type, input, { title, category, code: wanted } = {}) {
  const { fm: old, notes } = parseMarkdown(input);
  let { body } = parseMarkdown(input);
  const { categories, lawGroups } = meta();
  const t = text(title || old.title || /^#\s+(.+)$/m.exec(body)?.[1], 200);
  if (t.length < 3) throw httpError(400, 'عنوان لازم است (حداقل ۳ نویسه)');
  body = body.replace(/^#\s+.+\n/m, '');
  body = body.replace(/!\[([^\]]*)\]\((?!https:\/\/)[^)]*\)/g, () => { notes.push('یک عکس با مسیر محلی از متن برداشته شد؛ دوباره در داشبورد اضافه کنید.'); return ''; });
  const out = { title: t };
  if (type !== 'guides') Object.assign(out, { portal: text(old.portal, 100), official: text(old.official, 300) });
  const plainText = body.replace(/^:::.*$/gm, '').replace(/[#*>_`\[\]()-]/g, ' ').replace(/\s+/g, ' ').trim();
  const description = text(old.description, 200) || plainText.slice(0, 150) || t;
  const quick = (max) => text(old.quickAnswer, max) || description.slice(0, max);
  const faq = pairs(old.faq, 'q', 'a');
  let code = text(wanted || old.code, 40).toUpperCase(), rel;
  if (type === 'guides') {
    const cat = [category, old.category].find((c) => categories.some((x) => x.slug === c));
    if (!cat) throw httpError(400, 'دسته را انتخاب کنید (در فایل، دسته‌ی معتبری نبود)');
    if (!/^[A-Z]{2,5}-\d{3}$/.test(code) || (!wanted && content.hasCode(type, code))) { const c = nextCode(type, cat); if (code) notes.push(`کد ${code} نامعتبر یا تکراری بود ← ${c}`); code = c; }
    Object.assign(out, { description, category: cat, code, priority: ['A', 'B', 'C'].includes(old.priority) ? old.priority : 'B', portal: text(old.portal, 100), official: text(old.official, 300), delivery: ['remote', 'both', 'bandarabbas'].includes(old.delivery) ? old.delivery : 'remote', peyk: old.peyk === true, difficulty: text(old.difficulty, 40), timeNeeded: text(old.timeNeeded, 60), seoTitle: text(old.seoTitle, 100), quickAnswer: text(old.quickAnswer, 400), related: strList(old.related), laws: strList(old.laws), faq, quality: 'draft', draft: old.draft === true });
    rel = `src/content/guides/${cat}/${code}/index.md`;
  } else if (type === 'articles') {
    const topic = [category, old.topic].find((c) => categories.some((x) => x.slug === c));
    if (!topic) throw httpError(400, 'دسته (موضوع) را انتخاب کنید');
    if (!/^ART-[A-Z]{2,5}-\d{3}$/.test(code) || content.hasCode(type, code)) code = nextCode(type, topic);
    let slug = text(old.slug, 60).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || code.toLowerCase();
    if (fs.existsSync(path.join(ROOT, 'src/content/articles', `${slug}.md`))) slug = `${slug}-${code.toLowerCase()}`;
    Object.assign(out, { code, slug, description, topic, level: ['مبتدی', 'متوسط', 'پیشرفته'].includes(old.level) ? old.level : 'مبتدی', quickAnswer: quick(420), learn: strList(old.learn), glossary: pairs(old.glossary, 'term', 'meaning'), faq, guides: strList(old.guides), laws: strList(old.laws), related: strList(old.related), verified: false, draft: old.draft === true });
    rel = `src/content/articles/${slug}.md`;
  } else if (type === 'laws') {
    const group = [category, old.group].find((c) => lawGroups.some((x) => x.slug === c));
    if (!group) throw httpError(400, 'گروه قانون را انتخاب کنید');
    if (!/^LAW-[A-Z]{2,4}(-\d{3})?$/.test(code) || content.hasCode(type, code)) code = nextCode(type, group);
    Object.assign(out, { code, description, kind: ['law', 'article', 'principle', 'regulation'].includes(old.kind) ? old.kind : 'law', lawCode: text(old.lawCode, 6) || code.split('-')[1], lawName: text(old.lawName, 150) || t, articleNo: text(old.articleNo, 20), group, quickAnswer: quick(400), guides: strList(old.guides), keywords: strList(old.keywords), faq, sourceNote: text(old.sourceNote, 300), verified: false, draft: old.draft === true });
    rel = `src/content/laws/${code}.md`;
  } else throw httpError(404, 'نوع محتوا نامعتبر است');
  // فیلدهای خالی نوشته نشوند (YAML خالی = null و سایت خطا می‌دهد)
  for (const k of Object.keys(out)) if (out[k] === '' || (Array.isArray(out[k]) && !out[k].length)) delete out[k];
  if (type !== 'guides') out.quickAnswer ??= t;
  const lost = ['steps', 'video', 'cover'].filter((k) => old[k]);
  if (lost.length) notes.push(`بخش‌های ${lost.join('، ')} به فایل‌های کنار مقاله وابسته‌اند و وارد نشدند؛ در داشبورد دوباره اضافه کنید.`);
  const dump = yaml.dump(out, { lineWidth: -1, noRefs: true, forceQuotes: true, quotingType: '"' });
  return { code, rel, notes, markdown: `---\n${dump}---\n\n${body.trim()}\n` };
}

const TEMPLATE = (title) => `---\ndescription: ${JSON.stringify(`راهنمای ${title}`)}\n---\n\n## معرفی\n\nدرباره‌ی ${title} اینجا بنویسید.\n\n## قبل از شروع\n\n- مدارک لازم\n\n## مراحل انجام کار\n\n1. ⚠️ ${content.PLACEHOLDER}\n`;

export async function create(type, { title, category, markdown, code }, actor) {
  if (!config.types[type]) throw httpError(404, 'نوع محتوا نامعتبر است');
  const n = normalize(type, markdown?.trim() ? markdown : TEMPLATE(String(title ?? '').trim()), { title, category, code });
  if (fs.existsSync(inside(ROOT, n.rel)) || content.hasCode(type, n.code)) throw httpError(409, `${n.code} از قبل وجود دارد`);
  const snap = snaps.create({ label: `مورد تازه — ${n.code}`, files: [n.rel], actor });
  writeAtomic(inside(ROOT, n.rel), n.markdown);
  await content.register(type, n.rel);
  return { ...n, notes: markdown?.trim() ? n.notes : [], file: toPosix(n.rel), snapshotId: snap.id };
}
