#!/usr/bin/env python3
"""
نشست ۱۳A (آماده‌سازی) — پیدا کردن محتوای «چاپ و دفتر فنی» در export، روی سیستم خودتان.
بدون هوش مصنوعی و بدون اینترنت؛ خط‌به‌خط می‌خواند (حافظه کم).

اجرا:
  python3 scripts/extract_print_services.py <پوشه export> [--out print-office-candidates] [--pack 8]

خروجی (پوشه کوچک؛ همین پوشه را zip کنید و در چت بدهید):
  REPORT.md                      گزارش: هر خوشه چند مورد دارد + برترین‌ها (عنوان، سایت، تعداد کلمه، آدرس)
  candidates.jsonl               فهرست لاغر همه کاندیدها
  print-office-pack.jsonl        متن کامل N مورد برتر هر خوشه (برای بازنویسی در چت)

خوشه‌ها: print (پرینت/کپی/لمینت/فنر) · scan_type (اسکن/تایپ/تبدیل) · design_ad (طراحی و چاپ تبلیغاتی)
         menu_catalog (منو/کاتالوگ) · web (طراحی سایت) · technical (نقشه/پلات/دفتر فنی)
"""
import json, re, os, sys, glob, collections

SRC = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else None
if not SRC:
    print(__doc__); sys.exit(1)
OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'print-office-candidates'
PACK = int(sys.argv[sys.argv.index('--pack') + 1]) if '--pack' in sys.argv else 8

def norm(t): return re.sub(r'\s+', ' ', t.replace('\u200c', ' ').replace('\u200b', ' ')).strip()

CLUSTERS = {
 'print': r'پرینت|فتوکپی|زیراکس|کپی (?:سیاه|رنگی|اسناد|مدارک|کارت)|لمینت|فنر ?زنی|صحافی|چاپ (?:رنگی|سیاه|عکس|پایان|کتاب|دیجیتال|افست|پلاکارد)|پرینتر|چاپگر',
 'scan_type': r'اسکن|تایپ|ocr|تبدیل (?:pdf|پی ?دی ?اف|ورد|word|عکس به)|ویرایش (?:فایل|pdf|پی ?دی ?اف|ورد|word)|صفحه ?آرایی',
 'design_ad': r'طراحی (?:لوگو|بنر|تراکت|بروشور|پوستر|کارت ویزیت|سربرگ|استیکر|لیبل|تبلیغ|پاکت|ست اداری|بسته ?بندی)|چاپ (?:تراکت|بنر|بروشور|پوستر|کارت ویزیت|سربرگ|استیکر|لیبل|تبلیغاتی)|تراکت|کارت ویزیت|سربرگ|گرافیک|فتوشاپ|ایلاستریتور|کورل',
 'menu_catalog': r'منوی (?:رستوران|کافه|غذا|دیجیتال)|کاتالوگ|بروشور|qr ?code|کیو ?آر',
 'web': r'طراحی (?:سایت|وب ?سایت)|وب ?سایت (?:معرفی|شرکتی|فروشگاهی|خدماتی)|سایت (?:شرکتی|خدماتی|معرفی)|لندینگ|صفحه فرود|وردپرس|هاست|دامنه',
 'technical': r'نقشه|پلات|اتوکد|autocad|دفتر فنی|نقشه ?کشی|ماکت|سه ?بعدی|مدل ?سازی|رندر',
}
RX = {k: re.compile(v, re.I) for k, v in CLUSTERS.items()}
EXAM = re.compile(r'نمونه ?سوال|پاسخنامه|جزوه|گام ?به ?گام|کلید سوالات|بارم ?بندی')
NEWS = re.compile(r'اعلام نتایج|اسامی قبول|اطلاعیه|استخدام|زمان (?:برگزاری|ثبت ?نام|اعلام)')

def words(bl): return sum(len((b.get('text') or '').split()) for b in bl)

def main():
    os.makedirs(OUT, exist_ok=True)
    rows, full = [], {}
    for fn in sorted(glob.glob(os.path.join(SRC, '**/*.jsonl'), recursive=True)):
        site = os.path.basename(fn).replace('.jsonl', '')
        for line in open(fn, encoding='utf8'):
            try: d = json.loads(line)
            except Exception: continue
            title = norm(d.get('title', '')); bl = d.get('blocks', [])
            if EXAM.search(title) or NEWS.search(title): continue
            text = norm(' '.join(b.get('text', '') for b in bl if b.get('type') in ('paragraph', 'heading', 'list')))
            w = words(bl)
            if w < 120: continue
            best, bs = None, 0
            for k, rx in RX.items():
                s = 3 * len(rx.findall(title)) + min(len(rx.findall(text[:1500])), 4)
                if s > bs: best, bs = k, s
            if not best or bs < 3: continue
            rid = f"{site}:{d.get('slug')}"
            rows.append({'id': rid, 'site': site, 'slug': d.get('slug'), 'title': title, 'cluster': best, 'score': bs, 'words': w,
                         'headings': sum(b.get('type') == 'heading' for b in bl), 'url': d.get('url')})
            full[rid] = bl
    rows.sort(key=lambda r: (-r['score'], -r['words']))
    with open(os.path.join(OUT, 'candidates.jsonl'), 'w', encoding='utf8') as f:
        for r in rows: f.write(json.dumps(r, ensure_ascii=False) + '\n')
    rep = ['# کاندیدهای چاپ و دفتر فنی (از export)\n', f'جمع: {len(rows)}\n', '| خوشه | تعداد | سایت‌ها |', '|---|---|---|']
    byc = collections.defaultdict(list)
    for r in rows: byc[r['cluster']].append(r)
    for k in CLUSTERS:
        v = byc.get(k, []); sites = collections.Counter(r['site'] for r in v)
        rep.append(f"| {k} | {len(v)} | {', '.join(f'{s}:{n}' for s, n in sites.most_common())} |")
    with open(os.path.join(OUT, 'print-office-pack.jsonl'), 'w', encoding='utf8') as pk:
        for k in CLUSTERS:
            top = byc.get(k, [])[:30]
            rep += [f'\n## {k} — ۳۰ مورد برتر\n', '| امتیاز | کلمه | سایت | عنوان |', '|---|---|---|---|']
            for r in top: rep.append(f"| {r['score']} | {r['words']} | {r['site']} | {r['title']} |")
            for r in top[:PACK]:
                pk.write(json.dumps({**r, 'blocks': [{'type': b.get('type'), 'text': b.get('text', '')} for b in full[r['id']] if b.get('type') in ('paragraph', 'heading', 'list')]}, ensure_ascii=False) + '\n')
    open(os.path.join(OUT, 'REPORT.md'), 'w', encoding='utf8').write('\n'.join(rep) + '\n')
    print('\n'.join(rep[:12])); print(f'\nخروجی در پوشه «{OUT}» است؛ آن را zip کنید و در چت بدهید.')

main()
