#!/usr/bin/env python3
"""
نشست ۱۴A — ورود، دسته‌بندی، حذف تکراری و امتیازدهی کل خروجی اسکرپ (jsonl).
بدون هوش مصنوعی، بدون توکن؛ خط‌به‌خط (حافظه کم). برای ۱۸٬۵۰۰ مقاله چند ثانیه طول می‌کشد.

اجرا:
  python3 scripts/intake_export.py <پوشه export> <پوشه registry> [--out content-intake]

خروجی:
  content-intake/index.jsonl    فهرست لاغر همه مقاله‌ها (یک خط = یک مقاله) با class / status / topic / score
  content-intake/REPORT.md      گزارش آماری
  content-intake/batches/*.txt  دسته‌های ۲۵تایی برای بازنویسی (مرتب‌شده بر اساس امتیاز)

class:  service (راهنمای انجام کار) | article (توضیح ماندگار) | law (قانون/ماده) | news (خبر/زمان‌دار) | exam (نمونه‌سوال/جزوه) | other
status: keep | skip:<دلیل>
"""
import json, re, os, sys, glob, hashlib, collections

SRC = sys.argv[1]
REG = sys.argv[2] if len(sys.argv) > 2 and not sys.argv[2].startswith('--') else None
OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'content-intake'
EN = str.maketrans('۰۱۲۳۴۵۶۷۸۹', '0123456789')
def norm(t): return re.sub(r'\s+', ' ', t.replace('\u200c', ' ').replace('\u200b', ' ')).strip()

# ---------- موضوع‌ها (هم‌خوان با categories.json سایت) ----------
TOPICS = {
 'tax': r'مالیات|مودی|اظهارنامه|ارزش افزوده|کارپوشه|کارتخوان|پایانه فروشگاهی',
 'banking': r'چک|بانک|وام|حساب|سفته|کارت بانکی|اینترنت بانک|صیاد|تسهیلات',
 'judiciary': r'دادگاه|دادخواست|ابلاغ|ثنا|اجراییه|شکایت|دادسرا|وکالت|وکیل|حکم|دعوا|اعسار|داوری|شورای حل',
 'police': r'گواهی عدم سوء ?پیشینه|پلیس|\+10|کلانتری|گذرنامه|پاسپورت',
 'civil-registry': r'ثبت احوال|شناسنامه|کارت ملی|ازدواج|طلاق|نام خانوادگی|ولادت|فوت',
 'vehicle': r'خودرو|پلاک|خلافی|گواهینامه|برگ سبز|موتور سیکلت|بیمه شخص ثالث|راهور',
 'real-estate': r'ملک|اجاره|سند|مسکن|آپارتمان|رهن|سرقفلی|املاک|کد رهگیری|مالکیت',
 'insurance': r'بیمه|تامین اجتماعی|مستمری|بازنشستگی|سابقه بیمه|حق بیمه',
 'welfare': r'یارانه|کمک ?معیشت|بهزیستی|کمیته امداد|حمایت|مددجو|معلولیت',
 'business': r'پروانه کسب|کسب ?و ?کار|اتحادیه|اصناف|ثبت شرکت|برند|علامت تجاری|اینماد|مجوز',
 'customs': r'گمرک|واردات|صادرات|کارت بازرگانی|ترخیص',
 'edu': r'مدرسه|دبستان|دبیرستان|پایه|دانش آموز|کنکور|سنجش|مدارس|معلم|فرهنگیان|استعداد درخشان',
 'uni': r'دانشگاه|دکتری|کارشناسی|ارشد|رشته|پذیرش|دانشجو|امریه|المپیاد|ارزشیابی مدارک|پایان ?نامه',
 'health': r'پزشک|بیمارستان|نوبت دهی|دارو|درمان|پرستار|سلامت|روانشناس',
 'telecom': r'سیم ?کارت|اینترنت|همراه اول|ایرانسل|رایتل|ثابت|تلفن',
 'utilities': r'برق|گاز|آب|قبض|فاضلاب|مشترک',
 'digital': r'رمز|ایمیل|اپل|گوگل|اپلیکیشن|نرم ?افزار|سایت|سامانه|دولت من|هوش مصنوعی|اپ ',
 'pilgrimage': r'حج|عمره|زیارت|کربلا|عتبات|اربعین',
}
TOPIC_RE = {k: re.compile(v) for k, v in TOPICS.items()}
def topic_of(title, text):
    best, bs = 'other', 0
    for k, rx in TOPIC_RE.items():
        s = 3 * len(rx.findall(title)) + min(len(rx.findall(text[:1500])), 4)
        if s > bs: best, bs = k, s
    return best, bs

EXAM = re.compile(r'گام ?به ?گام|آدرس (?:دبیرستان|مدرسه|دبستان)|نمونه ?سوال|سوالات|پاسخنامه|کلید|جزوه|فیلم تدریس|بارم ?بندی|پاسخ تشریحی|دانلود کتاب|دفترچه (?!راهنما)')
NEWS = re.compile(r'اعلام نتایج|اسامی قبول|اسامی پذیرفته|کارنامه|کارت ورود به جلسه|زمان (?:برگزاری|ثبت ?نام|اعلام)|زمان بندی|تقویم|آخرین رتبه|تراز قبولی|استخدام|اطلاعیه|نتایج')
SERVICE = re.compile(r'^(?:نحوه|مراحل|ثبت ?نام|سامانه|استعلام|دریافت|مدارک لازم|وام|انتقالی|اخذ|تمدید|ساخت|ورود|پیگیری|اپلیکیشن|سایت)')
LAW = re.compile(r'^(?:ماده|اصل)\s*[\d۰-۹]+|^(?:متن )?قانون |قانون .*چیست|آیین ?نامه|بخشنامه')
YEAR = re.compile(r'14\d\d')
def words(blocks): return sum(len((b.get('text') or '').split()) for b in blocks)

def classify(site, title, text, their, nyear):
    t = norm(title)
    if EXAM.search(t): return 'exam'
    if site == 'samanehha': return 'service'
    if site == 'heyvalaw': return 'law' if LAW.search(t) else 'article'
    if their == 'news' or NEWS.search(t) or nyear >= 8: return 'news'
    if SERVICE.search(t): return 'service'
    return 'article'

def main():
    hashes = {}
    if REG:
        for f in glob.glob(os.path.join(REG, '*.json')):
            j = json.load(open(f, encoding='utf8'))
            for a in j['articles']: hashes[a['url']] = a.get('content_hash')
    os.makedirs(os.path.join(OUT, 'batches'), exist_ok=True)
    seen_hash, seen_title = {}, {}
    rows = []
    for fn in sorted(glob.glob(os.path.join(SRC, '**/*.jsonl'), recursive=True)):
        site = os.path.basename(fn).replace('.jsonl', '')
        for line in open(fn, encoding='utf8'):
            d = json.loads(line); bl = d['blocks']
            text = ' '.join(b.get('text', '') for b in bl if b.get('type') in ('paragraph', 'heading', 'list'))
            tt = text.translate(EN)
            cy = collections.Counter(YEAR.findall(tt)); nyear = max(cy.values()) if cy else 0
            cls = classify(site, d['title'], text, d.get('type'), nyear)
            w = words(bl); title = norm(d['title'])
            topic, ts = topic_of(title, text)
            status = 'keep'
            h = hashes.get(d['url']) or hashlib.md5(text[:2000].encode('utf8')).hexdigest()
            if w < 150: status = 'skip:too-short'
            elif cls == 'exam': status = 'skip:exam-material'
            elif cls == 'news': status = 'skip:news'
            elif h in seen_hash: status = 'skip:duplicate-content'
            elif (site, title) in seen_title: status = 'skip:duplicate-title'
            seen_hash.setdefault(h, d['slug']); seen_title.setdefault((site, title), d['slug'])
            heads = sum(b.get('type') == 'heading' for b in bl)
            score = 0
            if status == 'keep':
                score += {'service': 4, 'law': 3, 'article': 3}.get(cls, 0)
                score += 2 if 400 <= w <= 3500 else 0
                score += 2 if topic != 'other' else 0
                score += min(ts, 4)
                score += 1 if heads >= 3 else 0
                score -= 2 if nyear >= 3 else 0
            rows.append({'id': f'{site}:{d["slug"]}', 'site': site, 'slug': d['slug'], 'title': title, 'class': cls, 'status': status, 'topic': topic,
                         'words': w, 'headings': heads, 'year_mentions': nyear, 'their_type': d.get('type'), 'date': d.get('published_date'), 'score': score, 'url': d['url']})
    with open(os.path.join(OUT, 'index.jsonl'), 'w', encoding='utf8') as f:
        for r in rows: f.write(json.dumps(r, ensure_ascii=False) + '\n')
    # ---- گزارش
    keep = [r for r in rows if r['status'] == 'keep']
    rep = ['# گزارش ورود محتوا (نشست ۱۴A)\n', f'کل: {len(rows)} · نگه‌داشته: {len(keep)} · کنار گذاشته: {len(rows)-len(keep)}\n']
    rep += ['## کنار گذاشته‌ها به تفکیک دلیل\n', '| دلیل | تعداد |', '|---|---|']
    for k, v in collections.Counter(r['status'] for r in rows if r['status'] != 'keep').most_common(): rep.append(f'| {k} | {v} |')
    rep += ['\n## نگه‌داشته‌ها: سایت × نوع\n', '| سایت | خدمت | قانون | مقاله |', '|---|---|---|---|']
    for s in ('samanehha', 'heyvalaw', 'heyva'):
        c = collections.Counter(r['class'] for r in keep if r['site'] == s)
        rep.append(f'| {s} | {c["service"]} | {c["law"]} | {c["article"]} |')
    rep += ['\n## نگه‌داشته‌ها: موضوع\n', '| موضوع | تعداد | میانگین امتیاز |', '|---|---|---|']
    byt = collections.defaultdict(list)
    for r in keep: byt[r['topic']].append(r)
    for k, v in sorted(byt.items(), key=lambda kv: -len(kv[1])): rep.append(f'| {k} | {len(v)} | {sum(x["score"] for x in v)/len(v):.1f} |')
    # ---- دسته‌ها: ۲۵تایی به ترتیب امتیاز، جدا برای هر نوع
    for cls in ('service', 'article', 'law'):
        items = sorted([r for r in keep if r['class'] == cls], key=lambda r: -r['score'])
        for i in range(0, len(items), 25):
            with open(os.path.join(OUT, 'batches', f'{cls}-{i//25+1:03d}.txt'), 'w', encoding='utf8') as f:
                f.write('\n'.join(f"{r['id']}\t{r['topic']}\t{r['score']}\t{r['title']}" for r in items[i:i+25]) + '\n')
    nb = len(glob.glob(os.path.join(OUT, 'batches', '*.txt')))
    rep.append(f'\nدسته‌های بازنویسی: {nb} فایل ۲۵تایی در batches/')
    open(os.path.join(OUT, 'REPORT.md'), 'w', encoding='utf8').write('\n'.join(rep) + '\n')
    print('\n'.join(rep))

main()
