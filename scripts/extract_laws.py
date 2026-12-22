#!/usr/bin/env python3
"""
استخراج فهرست قوانین و ماده‌ها از خروجی اسکرپ (jsonl) و پیشنهاد کد.
اجرا:  python3 scripts/extract_laws.py <پوشه export> [--out laws-intake]
خروجی: laws-intake/candidates.json  و  laws-intake/REPORT.md  (بدون هوش مصنوعی؛ فایل‌به‌فایل)

کدگذاری:  LAW-<اختصار>  برای کل قانون ؛  LAW-<اختصار>-<سه‌رقمی>  برای یک ماده/اصل. اختصارها در src/data/law-abbr.json
"""
import json, re, os, sys, glob, collections
SRC = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else '.'
OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'laws-intake'
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ABBR = {k: v for k, v in json.load(open(f'{ROOT}/src/data/law-abbr.json', encoding='utf8')).items() if not k.startswith('_')}
NAME2ABBR = {  # نام‌های رایج → اختصار
    'قانون اساسی': 'CON', 'قانون مدنی': 'CIV', 'قانون مجازات اسلامی': 'PEN', 'قانون آیین دادرسی مدنی': 'CPC', 'قانون آیین دادرسی کیفری': 'CPR',
    'قانون اجرای احکام مدنی': 'ENF', 'قانون مالیات مستقیم': 'TAX', 'قانون مالیات های مستقیم': 'TAX', 'قانون مالیاتهای مستقیم': 'TAX',
    'قانون صدور چک': 'CHK', 'قانون کار': 'LAB', 'قانون تجارت': 'COM', 'قانون تامین اجتماعی': 'SSI', 'قانون بیمه شخص ثالث': 'TPL',
    'قانون شورای حل اختلاف': 'DSP', 'قانون پایانه های فروشگاهی': 'POS', 'قانون شهرداری': 'MUN'}
EN = str.maketrans('۰۱۲۳۴۵۶۷۸۹', '0123456789')
def norm(t): return re.sub(r'\s+', ' ', t.replace('\u200c', ' ').replace('\u200b', ' ')).strip()
GUIDE_HINT = {'TAX': ['TAX-011', 'BUS-020', 'TAX-015'], 'CHK': ['BNK-002', 'BNK-003'], 'DSP': ['JUD-010'], 'CPC': ['JUD-010', 'JUD-004'], 'CPR': ['JUD-010', 'JUD-004'],
              'CIV': ['REA-001', 'ETC-010'], 'TPL': ['VEH-004'], 'POS': ['TAX-015', 'TAX-016']}
items, seen = [], set()
for fn in sorted(glob.glob(os.path.join(SRC, '**/*.jsonl'), recursive=True)):
    site = os.path.basename(fn).replace('.jsonl', '')
    for line in open(fn, encoding='utf8'):
        d = json.loads(line); t = norm(d['title']); tt = t.translate(EN)
        m = re.match(r'^(ماده|اصل)\s*(\d+)\s*(?:از\s+)?(قانون[^؟]*?)(?:\s*چیست.*|\s*\(.*)?$', tt)
        if m:
            name = norm(m.group(3)); ab = next((a for n, a in NAME2ABBR.items() if name.startswith(n)), 'XXX')
            code = f'LAW-{ab}-{int(m.group(2)):03d}'; kind = 'article' if m.group(1) == 'ماده' else 'principle'
        elif re.match(r'^(متن )?قانون ', tt) or re.search(r'قانون .*(چیست|متن)', tt):
            name = re.sub(r'\s*(چیست|و تقسیم.*|و چند ماده.*)$', '', re.sub(r'^متن ', '', tt)); ab = next((a for n, a in NAME2ABBR.items() if name.startswith(n)), 'XXX')
            code = f'LAW-{ab}' if ab != 'XXX' else f'LAW-XXX:{name}'; kind = 'law'
        else: continue
        if code in seen: continue
        seen.add(code)
        items.append({'code': code, 'kind': kind, 'title': t, 'law': name, 'abbr': ab, 'source_site': site, 'slug': d['slug'], 'type': d.get('type'), 'blocks': d.get('block_count'), 'suggested_guides': GUIDE_HINT.get(ab, [])})
os.makedirs(OUT, exist_ok=True)
json.dump(items, open(f'{OUT}/candidates.json', 'w', encoding='utf8'), ensure_ascii=False, indent=1)
c = collections.Counter(i['abbr'] for i in items)
rep = ['# گزارش استخراج قوانین\n', f'جمع کاندیداها: {len(items)}\n', '| اختصار | تعداد | نام |', '|---|---|---|'] + [f'| {a} | {n} | {ABBR.get(a, "نیازمند اختصار جدید")} |' for a, n in c.most_common()]
open(f'{OUT}/REPORT.md', 'w', encoding='utf8').write('\n'.join(rep) + '\n')
print('\n'.join(rep))
