#!/usr/bin/env python3
"""
تبدیل خودکار راهنماهای قدیمی (اپراتورمحور) به ساختار کاربرمحور و سئو/AEO.
اجرا:  python3 scripts/modernize_guides.py [--apply] [--only CODE ...]
بدون --apply فقط خروجی را در /tmp/modernized می‌نویسد (پیش‌نمایش).

این اسکریپت «ساختار و لحن» را درست می‌کند و چیزی از خودش نمی‌سازد:
 - پاسخ کوتاه، خلاصه و FAQ فقط از اطلاعات همان مقاله ساخته می‌شوند.
 - «updated» (تاریخ بازبینی) عمداً گذاشته نمی‌شود، چون بازبینی با سامانه رسمی انجام نشده است.
مقاله‌هایی که quickAnswer دارند (نمونه‌های دستی) دست نمی‌خورند.
"""
import re, sys, json, glob, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
GUIDES = os.path.join(ROOT, 'src/content/guides')
APPLY = '--apply' in sys.argv
ONLY = set(sys.argv[sys.argv.index('--only') + 1:]) if '--only' in sys.argv else set()

FA = '۰۱۲۳۴۵۶۷۸۹'
fa = lambda n: ''.join(FA[int(c)] if c.isdigit() else c for c in str(n))

# ---------- بارگذاری همه مقاله‌ها ----------
def split(t):
    m = re.match(r'---\n(.*?)\n---\n?(.*)$', t, re.S)
    return m.group(1), m.group(2)

def fmget(fm, k):
    m = re.search(rf'^{k}:\s*"?(.*?)"?\s*$', fm, re.M)
    return m.group(1) if m else ''

guides = {}
for f in glob.glob(f'{GUIDES}/*/*/index.md'):
    t = open(f, encoding='utf8').read()
    fm, body = split(t)
    code = fmget(fm, 'code')
    guides[code] = dict(path=f, fm=fm, body=body, title=fmget(fm, 'title'), cat=fmget(fm, 'category'))
short = lambda g: g['title'].split('؛')[0].split(':')[0].strip()

# ---------- حضوری / غیرحضوری ----------
IN_PERSON = {'CORE-001', 'CORE-002', 'CORE-004', 'CORE-006', 'CORE-022', 'CORE-023', 'CORE-024', 'CORE-028', 'CORE-029'}
def delivery_of(code, title):
    if code in IN_PERSON or re.search(r'پرینت|کپی|لمینت|فنر|صحافی|اسکن', title) and code.startswith('CORE'):
        return 'bandarabbas'
    return 'remote'

DELIVERY_SHORT = {'remote': 'آنلاین برای همه شهرها.', 'both': 'آنلاین و حضوری در بندرعباس.', 'bandarabbas': 'حضوری در بندرعباس.'}
DELIVERY_ANS = {
    'remote': 'بله. این کار را آنلاین و برای همه شهرها انجام می‌دهیم؛ کافی است تماس بگیرید یا پیام بدهید و مدارک را بفرستید.',
    'both': 'بله. در همه شهرها آنلاین انجام می‌دهیم و اگر در بندرعباس هستید می‌توانید حضوری هم بیایید.',
    'bandarabbas': 'بله، حضوری و فقط در بندرعباس. اگر در شهر دیگری هستید، راهنمای همین صفحه را خودتان دنبال کنید یا برای مشورت تماس بگیرید.',
}

# ---------- لحن: اپراتور → کاربر ----------
IMP = {'کن': 'کنید', 'نکن': 'نکنید', 'بده': 'بدهید', 'نده': 'ندهید', 'بگو': 'بگویید', 'نگو': 'نگویید', 'بپرس': 'بپرسید',
       'بخواه': 'بخواهید', 'ببین': 'ببینید', 'بزن': 'بزنید', 'نزن': 'نزنید', 'بگیر': 'بگیرید', 'نگیر': 'نگیرید', 'برو': 'بروید',
       'بگذار': 'بگذارید', 'باش': 'باشید', 'نباش': 'نباشید', 'بنویس': 'بنویسید', 'بفرست': 'بفرستید', 'بردار': 'بردارید',
       'بیاور': 'بیاورید', 'بزار': 'بگذارید', 'ببر': 'ببرید', 'بخر': 'بخرید', 'بشناس': 'بشناسید', 'بساز': 'بسازید',
       'انتخاب کن': 'انتخاب کنید'}
VERB3 = {'دارد': 'دارید', 'ندارد': 'ندارید', 'می‌تواند': 'می‌توانید', 'نمی‌تواند': 'نمی‌توانید', 'بتواند': 'بتوانید', 'نتواند': 'نتوانید',
         'می‌خواهد': 'می‌خواهید', 'نمی‌خواهد': 'نمی‌خواهید', 'بخواهد': 'بخواهید', 'است': 'هستید', 'نیست': 'نیستید', 'باشد': 'باشید',
         'نباشد': 'نباشید', 'شود': 'شوید', 'نشود': 'نشوید', 'کند': 'کنید', 'نکند': 'نکنید', 'می‌کند': 'می‌کنید', 'نمی‌کند': 'نمی‌کنید',
         'دهد': 'دهید', 'ندهد': 'ندهید', 'می‌دهد': 'می‌دهید', 'ببیند': 'ببینید', 'بگیرد': 'بگیرید', 'بفرستد': 'بفرستید',
         'می‌داند': 'می‌دانید', 'نمی‌داند': 'نمی‌دانید', 'بدهد': 'بدهید', 'آورد': 'آورید', 'ببرد': 'ببرید', 'خواهد': 'خواهید',
         'نخواهد': 'نخواهید', 'رسید': 'رسیدید', 'می‌رود': 'می‌روید', 'برود': 'بروید', 'بیاید': 'بیایید', 'می‌آید': 'می‌آیید',
         'می‌گیرد': 'می‌گیرید', 'می‌خرد': 'می‌خرید', 'بخرد': 'بخرید', 'کرده': 'کرده‌اید'}
W = r'(?<![\w\u200c])'
WE = r'(?![\w\u200c])'

def fix_tone(t):
    # عبارت‌های کامل
    t = re.sub(r'\s*(?:و\s+)?به مشتری تحویل (?:بده|بدهید)', ' و نگه دارید', t)
    t = re.sub(r'از مشتری بپرسید?\s*:?', 'اول مشخص کنید:', t)
    t = re.sub(r'از مشتری بخواه(?:ید)?\s+(.+?)\s+کند', r'\1 کنید', t)
    t = re.sub(r'از مشتری بخواه(?:ید)?\s*', 'لازم است ', t)
    t = re.sub(r'به مشتری (?:بگو|بگویید|توضیح بده|توضیح بدهید|توصیه کن|توصیه کنید|یادآوری کن|یادآوری کنید|هشدار بده|هشدار بدهید|تاکید کن|تاکید کنید|اطلاع بده|اطلاع بدهید)\s*(?=که|تا)', 'توجه کنید ', t)
    t = re.sub(r'به مشتری (?:بگو|بگویید|توضیح بده|توضیح بدهید|توصیه کن|توصیه کنید|یادآوری کن|یادآوری کنید|هشدار بده|هشدار بدهید|تاکید کن|تاکید کنید|اطلاع بده|اطلاع بدهید)', 'این نکته را در نظر بگیرید', t)
    t = re.sub(r'(?:مشتری را )?راهنمایی کن(?:ید)?', 'راهنمایی بگیرید', t)
    t = re.sub(r'با مشتری ((?:\S+ ){0,2}?)(?:تایید کن|مرور کن|بررسی کن)(?:ید)?', r'\1را مرور کنید', t)
    t = re.sub(r'(?:سیستم|رایانه|کامپیوتر)\s+کافینت', 'رایانه', t)
    t = re.sub(r'\(برای اپراتور کافینت\)', '', t)
    t = t.replace('اپراتور کافینت', 'شما').replace('کافینت', 'کافی نت یار')
    # مشتری + فعل سوم‌شخص
    def subj(m):
        rest = m.group(2)
        toks = rest.split(' ')
        out, changed = [], False
        for i, tk in enumerate(toks):
            if i < 4 and not changed:
                core = re.sub(r'[\.،؛:!؟\)\*]+$', '', tk)
                tail = tk[len(core):]
                if core in VERB3:
                    out.append(VERB3[core] + tail); changed = True; continue
            out.append(tk)
        return ('شما ' if changed else m.group(0).split(' ')[0] + ' ') + ' '.join(out)
    t = re.sub(r'(مشتری)\s+((?:\S+\s*){1,5})', lambda m: subj(m) if any(re.sub(r'[\.،؛:!؟\)\*]+$', '', x) in VERB3 for x in m.group(2).split(' ')[:4]) else m.group(0), t)
    # مشتری باقی‌مانده
    t = re.sub(r'(اگر|که|و|،|\n)\s*مشتری(?=\s)', lambda m: m.group(1) + ' متقاضی', t)
    t = re.sub(r'(?<=\S) مشتری(?![\w\u200c])', ' شما', t)
    t = re.sub(r'^مشتری', 'متقاضی', t, flags=re.M)
    t = t.replace('مشتری', 'متقاضی')
    # امر مفرد → مؤدبانه
    for k in sorted(IMP, key=len, reverse=True):
        t = re.sub(W + re.escape(k) + WE, IMP[k], t)
    t = t.replace('  ', ' ')
    return t

HEAD = [
    (r'^## .*مراحل انجام کار.*$', '## مراحل انجام کار'),
    (r'^## .*مدارک لازم.*$', '## قبل از شروع، این‌ها را آماده کنید'),
    (r'^## .*مدارک مورد نیاز.*$', '## قبل از شروع، این‌ها را آماده کنید'),
    (r'^## .*(?:نکات و خطاهای رایج|خطاهای رایج).*$', '## نکات مهم و خطاهای رایج'),
    (r'^## منابع\s*$', '## منبع رسمی'),
    (r'^## .*هشدار حقوقی.*$', '## هشدار حقوقی'),
    (r'^## .*توضیح مهم برای کافینت.*$', '## توضیح مهم'),
    (r'^## .*نکته اپراتور.*$', '## نکته مهم'),
    (r'^## .*چه زمانی این SOP لازم است.*$', '## چه زمانی این خدمت لازم است؟'),
    (r'^## 🎯 قبل از شروع کار.*$', '## قبل از شروع'),
    (r'^## 💰 هزینه.*$', '## هزینه و پرداخت'),
    (r'^## 🔗.*$', '## خدمات مرتبط'),
    (r'^## 🔄.*$', '## خدمات مرتبط'),
    (r'^## ⚠️ (.*)$', r'## \1'),
]

COST_BAD = re.compile(r'تعرفه داخلی|هزینه خدمت کافینت|هزینه خدمت کافی|خدمت کافینت')

def fix_cost_sections(body):
    parts = re.split(r'(?m)^(?=## )', body)
    out = []
    for p in parts:
        if re.match(r'## (?:💰 )?هزینه', p):
            lines = p.split('\n')
            kept = [l for l in lines[1:] if l.strip() and not COST_BAD.search(l)]
            if not kept:
                continue
            out.append('## هزینه و پرداخت\n\n' + '\n'.join(kept) + '\n\n')
        else:
            out.append(p)
    return ''.join(out)

def link_codes(body, self_code):
    protected = []
    def prot(m):
        protected.append(m.group(0)); return f'\u0001{len(protected)-1}\u0001'
    b = re.sub(r'\]\([^)]*\)', prot, body)
    found = []
    def rep(m):
        c = m.group(1)
        if c == self_code: return ''
        if c in guides:
            if c not in found: found.append(c)
            return f'[{short(guides[c])}](../{c})'
        return '\u0002'
    b = re.sub(r'(?<![\w/-])([A-Z]{2,5}-\d{3})(?![\w-])', rep, b)
    b = re.sub(r'\s*\(\s*\u0002(?:\s*[/،]\s*\u0002)*\s*\)', '', b)
    b = b.replace('\u0002', 'خدمت مرتبط')
    b = re.sub(r'\u0001(\d+)\u0001', lambda m: protected[int(m.group(1))], b)
    return b, found

def safe_tone(t):
    """فقط جایگزینی‌های بی‌خطر. بازنویسی جمله‌های مرحله‌ها خودکار انجام نمی‌شود (فارسی را خراب می‌کند)؛
    آن کار با docs/AI-REWRITE-PROMPT.md یا دستی انجام شود."""
    t = t.replace('(برای اپراتور کافینت)', '')
    return t

def clean(s): return re.sub(r'\s+', ' ', re.sub(r'\*\*|`', '', s)).strip()

def convert(code, g):
    fm, body, title = g['fm'], g['body'], short(g)
    if re.search(r'^quickAnswer:', fm, re.M): return None
    portal = fmget(fm, 'portal')
    # --- استخراج از بلوک‌های ماشینی ---
    note = re.search(r':::note\[اطلاعات کلی\]\n(.*?)\n:::', body, re.S)
    official = ''
    if note:
        m = re.search(r'-\s*(?:سامانه رسمی|سامانه/ابزار|سامانه)\s*:\s*(.+)', note.group(1))
        if m: official = clean(m.group(1))
    if not official and portal and portal not in ('General', 'عمومی', 'Various'): official = portal
    official = re.split(r'[—\(]', official)[0].strip()[:70]
    if not re.search(r'[A-Za-z]{3,}', official): official = ''
    docs = re.search(r'^## .*(?:مدارک لازم|مدارک مورد نیاز)[^\n]*\n(.*?)(?=^## |\Z)', body, re.S | re.M)
    doc_items = [clean(re.sub(r'^[-*]\s*(?:\[.\]\s*)?', '', l)) for l in (docs.group(1).split('\n') if docs else []) if re.match(r'^[-*]\s', l)]
    doc_items = [d.replace(' مشتری', ' شما').replace('مشتری', 'شما').replace('خودش', 'خودتان') for d in doc_items if d and 'کافینت' not in d][:6]
    steps_sec = re.search(r'^## .*مراحل انجام کار[^\n]*\n(.*?)(?=^## |\Z)', body, re.S | re.M)
    n_steps = len(re.findall(r'^\d+\.\s', steps_sec.group(1), re.M)) if steps_sec else 0
    if not n_steps:
        m = re.search(r'در \*\*(\S+) مرحله\*\*', body)
        n_steps = 0 if not m else int(''.join(str(FA.index(c)) if c in FA else c for c in m.group(1)))
    delivery = delivery_of(code, title)
    # --- بدنه ---
    b = re.sub(r':::summary\[خلاصه سریع\]\n.*?\n:::\n*', '', body, flags=re.S)
    b = re.sub(r':::note\[اطلاعات کلی\]\n.*?\n:::\n*', '', b, flags=re.S)
    b = re.sub(r':::warning\[نیاز به تایید دستی\]\nندارد[^\n]*\n:::\n*', '', b)
    b = fix_cost_sections(b)
    for pat, rep in HEAD: b = re.sub(pat, rep, b, flags=re.M)
    b = safe_tone(b)
    b, found = link_codes(b, code)
    where = {'remote': 'آنلاین (برای همه شهرها)', 'both': 'آنلاین یا حضوری در بندرعباس', 'bandarabbas': 'حضوری در بندرعباس'}[delivery]
    summ = [f'- **نتیجه:** {title} را انجام می‌دهید و نتیجه را دریافت می‌کنید.']
    if doc_items: summ.append('- **چه چیزی لازم دارید:** ' + '، '.join(doc_items[:3]) + ('، ...' if len(doc_items) > 3 else '') + '.')
    summ.append(f'- **کجا:** {official + ' · ' if official else ''}{where}.')
    if n_steps: summ.append(f'- **تعداد مراحل:** {fa(n_steps)} مرحله.')
    b = ':::summary[خلاصه برای شما]\n' + '\n'.join(summ) + '\n:::\n\n' + b.lstrip('\n')
    b = re.sub(r'\n{3,}', '\n\n', b).rstrip() + '\n'
    # --- پاسخ کوتاه ---
    parts = []
    if official: parts.append(f'برای {title}، {"از سامانه" if re.search(r"[a-z]\.", official) else "از"} {official} اقدام کنید')
    else: parts.append(f'{title} را با راهنمای همین صفحه انجام دهید')
    if doc_items: parts.append('مدارک اصلی: ' + '، '.join(doc_items[:3]))
    if n_steps: parts.append(f'حدود {fa(n_steps)} مرحله دارد')
    qa = '؛ '.join(parts) + '. ' + ('اگر وقت ندارید، آن را آنلاین به ما بسپارید.' if delivery == 'remote' else 'برای انجام حضوری در بندرعباس با ما تماس بگیرید.')
    if len(qa) > 320: qa = qa[:317].rsplit(' ', 1)[0] + '…'
    # --- FAQ ---
    faq = []
    if doc_items: faq.append((f'برای {title} چه مدارکی لازم است؟', 'معمولاً این موارد لازم است: ' + '، '.join(doc_items) + '. جزئیات بیشتر در بخش «قبل از شروع» همین صفحه آمده است.'))
    if official: faq.append((f'{title} را از کجا انجام دهم؟', f'از طریق {official}. مراحل را قدم‌به‌قدم در همین صفحه ببینید.'))
    faq.append((f'آیا می‌توانید {title} را برایم انجام دهید؟', DELIVERY_ANS[delivery]))
    faq.append((f'هزینه {title} چقدر است؟', 'هزینه‌ها و تعرفه‌ها تغییر می‌کنند و برای همین در سایت قیمت نمی‌نویسیم. هزینه رسمی را سامانه مربوطه اعلام می‌کند و برای قیمت روز انجام کار توسط ما با ما تماس بگیرید.'))
    if n_steps: faq.append((f'{title} چند مرحله دارد؟', f'حدود {fa(n_steps)} مرحله دارد که همه در بخش «مراحل انجام کار» همین صفحه آمده است.'))
    # --- فرانت‌مَتر ---
    lines = fm.split('\n')
    desc = f'{title} را قدم‌به‌قدم انجام دهید: مدارک لازم، مراحل و خطاهای رایج. {DELIVERY_SHORT[delivery]}'
    lines = [f'description: {json.dumps(desc, ensure_ascii=False)}' if l.startswith('description:') else l for l in lines]
    existing_rel = re.search(r'^related:\s*\[(.*?)\]', fm, re.M)
    rel = [x.strip().strip('"\'') for x in existing_rel.group(1).split(',')] if existing_rel and existing_rel.group(1).strip() else []
    for c in found:
        if c not in rel: rel.append(c)
    rel = [r for r in rel if r in guides and r != code][:6]
    lines = [l for l in lines if not l.startswith('related:')]
    seo = f'{title}؛ مدارک و مراحل انجام'
    add = [f'delivery: "{delivery}"']
    if len(seo) <= 58: add.append(f'seoTitle: {json.dumps(seo, ensure_ascii=False)}')
    if rel: add.append('related: [' + ', '.join(f'"{r}"' for r in rel) + ']')
    add.append(f'quickAnswer: {json.dumps(qa, ensure_ascii=False)}')
    add.append('faq:')
    for q, a in faq: add += [f'  - q: {json.dumps(q, ensure_ascii=False)}', f'    a: {json.dumps(a, ensure_ascii=False)}']
    return '---\n' + '\n'.join(lines + add) + '\n---\n\n' + b

out_dir = '/tmp/modernized'
os.makedirs(out_dir, exist_ok=True)
done = skipped = 0
for code, g in sorted(guides.items()):
    if ONLY and code not in ONLY: continue
    res = convert(code, g)
    if res is None: skipped += 1; continue
    done += 1
    open(g['path'] if APPLY else f'{out_dir}/{code}.md', 'w', encoding='utf8').write(res)
print(f'{"اعمال شد" if APPLY else "پیش‌نمایش"}: {done} مقاله تبدیل شد، {skipped} مقاله (بازنویسی دستی) دست نخورد.')
