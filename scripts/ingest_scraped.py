#!/usr/bin/env python3
"""
مرحله ۱ پایپ‌لاین محتوا (نمونه اولیه): خواندن JSONهای اسکرپ‌شده، دسته‌بندی، لاغر کردن و استخراج اجزا.
بدون هوش مصنوعی و بدون توکن؛ فایل‌به‌فایل (stream) پردازش می‌شود، پس برای صدها مگابایت هم مشکل حافظه ندارد.

اجرا:   python3 scripts/ingest_scraped.py <پوشه‌ی JSONها> [--out intake]
خروجی:  intake/<site>/<slug>.json  (لاغر، بدون html_clean)  +  intake/REPORT.md  (جدول دسته‌بندی)

نوع هر مورد (type):
  service  → راهنمای انجام یک کار (سامانه، مراحل، تصویر) → قالب «راهنمای خدمت» سایت
  article  → مقاله توضیحی/آموزشی ماندگار (مثل مقالات حقوقی) → دسته «مقاله‌ها» (جدا از خدمات)
  news     → خبر/اطلاعیه زمان‌دار (نتایج، ثبت‌نام، استخدام) → فقط اگر تاریخ انقضا بگذاریم؛ پیش‌فرض: کنار گذاشته
دسته‌بندی با قاعده‌های ساده است و باید روی نمونه چک شود (خروجی را در REPORT.md ببینید).
"""
import json, os, re, sys, glob, collections
from urllib.parse import urlparse, unquote

SRC = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else '.'
OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'intake'
EN = str.maketrans('۰۱۲۳۴۵۶۷۸۹', '0123456789')
NEWS_WORDS = re.compile(r'اسامی قبول|اعلام نتایج|نتایج|زمان ثبت ?نام|استخدام|اطلاعیه|کارنامه|دفترچه|ظرفیت پذیرش')
SERVICE_WORDS = re.compile(r'اخذ|ارزشیابی|ادامه تحصیل|نحوه|چگونه|ثبت ?نام|ساخت|دریافت|استعلام|سامانه|ورود|اپلیکیشن|مراحل|پیگیری|تمدید|درخواست')
STEP_HEAD = re.compile(r'مراحل|نحوه|چگونه|روش|گام')

def classify(d):
    title = d['title']; blocks = d['content_blocks']
    text = ' '.join(b.get('text', '') for b in blocks).translate(EN)
    years = collections.Counter(re.findall(r'14\d\d', text))
    cur = max(years.values()) if years else 0                       # بیشترین تکرار یک سال در متن
    imgs = sum(b['type'] == 'image' for b in blocks)
    ctas = sum(b['type'] == 'cta' for b in blocks)
    gov = [l for l in d['internal_links'] if l['link_type'] == 'external' and re.search(r'\.(gov\.ir|ir)$', urlparse(l['target_url']).netloc)]
    score = {'news': 0, 'service': 0, 'article': 0}
    if cur >= 8: score['news'] += 3                                  # متن پر از «۱۴۰۵»
    if NEWS_WORDS.search(title): score['news'] += 2
    if imgs >= 3 and ctas >= 2: score['service'] += 3                # راهنمای تصویری مرحله‌ای
    if gov: score['service'] += 1
    if SERVICE_WORDS.search(title): score['service'] += 2
    if d['site'] == 'samanehha': score['service'] += 2
    if d['comments']: score['article'] += 2                          # پرسش و پاسخ کاربران
    if d['site'] == 'heyvalaw': score['article'] += 3
    if re.search(r'چیست|شرایط|تفاوت|ابطال|اثبات|حکم', title): score['article'] += 1
    t = max(score, key=score.get)
    return t, score, cur, imgs, ctas

def faq_from(d):
    out = []
    for c in d['comments']:
        if c.get('question') and c.get('answer'):
            out.append({'q': c['question'].strip(), 'a': c['answer'].strip(), 'source': 'comment'})
    # «سوالات متداول» داخل متن: عنوان سطح ۴ = سؤال، پاراگراف بعدی = پاسخ
    bl = d['content_blocks']; in_faq = False; q = None
    for b in bl:
        if b['type'] == 'heading' and 'سوال' in b['text'] and 'متداول' in b['text']: in_faq = True; continue
        if in_faq and b['type'] == 'heading': q = re.sub(r'^[\d۰-۹]+\s*[-.)]\s*|✔️|✅', '', b['text']).strip(); continue
        if in_faq and b['type'] == 'paragraph' and q:
            out.append({'q': q, 'a': b['text'].strip(), 'source': 'faq-block'}); q = None
    return out

SOCIAL = {'t.me', 'telegram.me', 'ble.ir', 'instagram.com', 'eitaa.com', 'rubika.ir', 'wa.me', 'aparat.com', 'twitter.com', 'linkedin.com', 'facebook.com', 'youtube.com'}

def official_links(d):
    seen, res = set(), []
    for l in d['internal_links']:
        if l['link_type'] != 'external': continue
        host = urlparse(l['target_url']).netloc.replace('www.', '')
        if host in seen or host.endswith(('heyvagroup.com', 'heyvalaw.com', 'samanehha.com')) or host in SOCIAL: continue
        seen.add(host); res.append({'host': host, 'url': l['target_url'], 'anchor': l['anchor_text']})
    return res

def related_slugs(d):
    out = []
    for l in d['internal_links']:
        if l['link_type'] == 'internal' and not re.search(r'\.(jpg|jpeg|png|webp)', l['target_url'], re.I):
            out.append(unquote(os.path.basename(urlparse(l['target_url']).path)).replace('.html', ''))
    return list(dict.fromkeys(out))

def main():
    files = sorted(glob.glob(os.path.join(SRC, '**/*.json'), recursive=True))
    rows, raw_total, slim_total = [], 0, 0
    for f in files:
        raw = os.path.getsize(f); raw_total += raw
        d = json.load(open(f, encoding='utf8'))
        t, score, cur, imgs, ctas = classify(d)
        slim = {
            'site': d['site'], 'slug': d['slug'], 'title': d['title'], 'source_url': d['url'], 'scraped_at': d['scraped_at'],
            'type': t, 'scores': score, 'year_mentions': cur, 'images': imgs,
            'blocks': d['content_blocks'], 'faq': faq_from(d), 'official_links': official_links(d), 'related_slugs': related_slugs(d),
        }
        od = os.path.join(OUT, d['site']); os.makedirs(od, exist_ok=True)
        s = json.dumps(slim, ensure_ascii=False, indent=1)
        open(os.path.join(od, d['slug'] + '.json'), 'w', encoding='utf8').write(s)
        slim_total += len(s.encode('utf8'))
        rows.append((d['site'], d['title'], t, score, cur, imgs, len(slim['faq']), len(slim['official_links']), len(slim['related_slugs'])))
    rep = ['# گزارش دسته‌بندی (نمونه)\n', '| سایت | عنوان | نوع | امتیاز | تکرار سال | تصویر | FAQ | سامانه رسمی | لینک مرتبط |', '|---|---|---|---|---|---|---|---|---|']
    for r in rows: rep.append(f'| {r[0]} | {r[1]} | **{r[2]}** | {r[3]} | {r[4]} | {r[5]} | {r[6]} | {r[7]} | {r[8]} |')
    rep.append(f'\nحجم خام: {raw_total/1024:.0f} KB → لاغر: {slim_total/1024:.0f} KB ({slim_total*100//max(raw_total,1)}٪)')
    os.makedirs(OUT, exist_ok=True)
    open(os.path.join(OUT, 'REPORT.md'), 'w', encoding='utf8').write('\n'.join(rep) + '\n')
    print('\n'.join(rep))

main()
