#!/usr/bin/env python3
"""
نشست ۱۴D — سنجش «قابل‌فهم بودن» متن برای کاربر مبتدی (قاعده‌محور، بدون هوش مصنوعی).
اجرا:  python3 scripts/readability.py [مسیر فایل‌ها یا پوشه‌ها ...]     (پیش‌فرض: مقاله‌ها)
هشدار می‌دهد: جمله‌های بلند، اصطلاح حقوقی/فنی بدون توضیح، عبارت‌های رسمی و خشک، نبود عنوان/خلاصه/مثال.
این فقط یک فیلتر اولیه است؛ قضاوت اصلی با «شبیه‌سازی خواننده» (docs/READER-SIMULATION-PROMPT.md) و بازبینی انسانی است.
"""
import re, sys, glob, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
args = sys.argv[1:] or [f'{ROOT}/src/content/articles']
files = []
for a in args: files += sorted(glob.glob(f'{a}/**/*.md', recursive=True)) if os.path.isdir(a) else [a]

JARGON = ['ابلاغیه', 'اخطاریه', 'اجراییه', 'موکل', 'عزل', 'اقاله', 'حجر', 'مخاطب', 'ایراد', 'خوانده', 'خواهان', 'دادخواست', 'مستمری', 'نسخ', 'تنفیذ', 'تضمین', 'سفیه', 'منفسخ', 'قائم ?مقام', 'ذی ?نفع', 'ثنا']
STIFF = ['لازم به ذکر است', 'همان‌طور که گفته شد', 'همانطور که گفته شد', 'مقتضی است', 'بدینوسیله', 'می‌بایست', 'علی‌هذا', 'به موجب', 'مع‌الوصف', 'بنابراین می‌توان گفت', 'در این راستا']
def split_fm(t):
    m = re.match(r'---\n(.*?)\n---\n?(.*)$', t, re.S); return (m.group(1), m.group(2)) if m else ('', t)

tot = 0
for f in files:
    fm, body = split_fm(open(f, encoding='utf8').read())
    plain = re.sub(r':::[a-z]*(?:\[[^\]]*\])?|^\s*[>|#\-*\d.]+\s*', ' ', re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', body), flags=re.M)
    sents = [s.strip() for s in re.split(r'[.؟!؛]\s|\n+', plain) if len(s.split()) >= 3]
    wl = [len(s.split()) for s in sents] or [0]
    avg = sum(wl) / len(wl); longs = sum(1 for x in wl if x > 30)
    glossary = re.findall(r'term:\s*"([^"]+)"', fm)
    gl_text = ' '.join(glossary) + ' ' + ' '.join(re.findall(r'«([^»]+)»|\(([^)]+)\)', body)[0] if False else [])
    unexplained = []
    for j in JARGON:
        if re.search(j, body):
            explained = any(re.search(j, g) for g in glossary) or re.search(rf'{j}[^.\n]{{0,25}}(یعنی|به معنی|یعنی)|(یعنی|به معنی)[^.\n]{{0,40}}{j}|\*\*{j}[^*]*\*\*', body)
            if not explained: unexplained.append(j.replace(' ?', ' '))
    stiff = [s for s in STIFF if s in body]
    warns = []
    if avg > 22: warns.append(f'میانگین طول جمله زیاد است ({avg:.0f} کلمه؛ هدف: زیر ۲۰)')
    if longs: warns.append(f'{longs} جمله بلندتر از ۳۰ کلمه')
    if unexplained: warns.append('اصطلاح بدون توضیح: ' + '، '.join(unexplained))
    if stiff: warns.append('عبارت رسمی/خشک: ' + '، '.join(stiff))
    if len(re.findall(r'^## ', body, re.M)) < 3: warns.append('کمتر از ۳ سرفصل')
    if 'quickAnswer' not in fm: warns.append('بدون پاسخ کوتاه')
    if not re.search(r'مثلاً|فرض کنید|مثال', body): warns.append('بدون مثال روزمره («مثلاً»، «فرض کنید»)')
    if not re.search(r'حالا چه کار کنم|در عمل چه کنم|قدم بعدی|حالا چه', body): warns.append('بدون بخش «حالا چه کار کنم؟»')
    tot += len(warns)
    print(f'{"✅" if not warns else "⚠️ "} {os.path.relpath(f, ROOT)}  [میانگین جمله {avg:.0f}]')
    for w in warns: print('    -', w)
print(f'\nجمع هشدار: {tot} در {len(files)} فایل')
