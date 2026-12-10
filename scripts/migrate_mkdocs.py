#!/usr/bin/env python3
"""مهاجرت راهنماهای MkDocs به ساختار Astro.
اجرا:  python3 scripts/migrate_mkdocs.py <مسیر پوشه docs قدیمی>
- فرانت‌مَتر جدید می‌سازد، !!! را به callout تبدیل می‌کند، تصاویر موجود را حفظ می‌کند.
- اگر فایل مقصد یک خط cover داشته باشد، همان را نگه می‌دارد.
"""
import re, sys, pathlib, collections

SRC = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'docs')
DST = pathlib.Path(__file__).resolve().parent.parent / 'src/content/guides'
CAT_FA = {  # برای توضیح پیش‌فرض
    'core':'خدمات پایه','digital':'خدمات دیجیتال','tax':'مالیات','banking':'بانکی','business':'کسب‌وکار',
    'customs':'گمرک و تجارت','insurance':'بیمه','welfare':'رفاه','judiciary':'قضایی','police':'پلیس',
    'civil-registry':'ثبت احوال','vehicle':'خودرو','real-estate':'املاک','edu':'آموزش','uni':'دانشگاهی',
    'health':'سلامت','telecom':'مخابرات','utilities':'قبوض','pilgrimage':'زیارت','other':'متفرقه'}
TYPES = {'info','warning','danger','tip','note','success','summary','result'}

def parse_fm(t):
    m = re.match(r'---\n(.*?)\n---\n?(.*)', t, re.S)
    fm = {}
    for l in m.group(1).split('\n'):
        k, _, v = l.partition(':')
        fm[k.strip()] = v.strip().strip('"').strip("'")
    return fm, m.group(2)

def admonitions(body):
    out, lines, i = [], body.split('\n'), 0
    n = 0
    while i < len(lines):
        m = re.match(r'^!!!\s+(\w+)(?:\s+"(.*)")?\s*$', lines[i])
        if not m:
            out.append(lines[i]); i += 1; continue
        typ, title = m.group(1), (m.group(2) or '').replace('[', '(').replace(']', ')')
        typ = typ if typ in TYPES else 'note'
        i += 1; block = []
        while i < len(lines):
            if lines[i].startswith('    ') or lines[i].startswith('\t'):
                block.append(re.sub(r'^(    |\t)', '', lines[i])); i += 1
            elif lines[i].strip() == '' and i + 1 < len(lines) and (lines[i+1].startswith('    ') or lines[i+1].startswith('\t')):
                block.append(''); i += 1
            else: break
        out += [f':::{typ}' + (f'[{title}]' if title else ''), *block, ':::', '']
        n += 1
    return '\n'.join(out), n

def short(x, n=45):
    x = re.sub(r'[*_`]', '', x).split('(')[0].split('—')[0].strip()
    if len(x) > n: x = x[:n].rsplit(' ', 1)[0]
    words = x.split()
    while words and words[-1] in ('یا', 'و', 'با', 'به', 'از', 'در', 'برای'): words.pop()
    return ' '.join(words)

def fa(n): return str(n).translate(str.maketrans('0123456789', '۰۱۲۳۴۵۶۷۸۹'))

def first_paragraph(text):
    for p in re.split(r'\n\s*\n', text.strip()):
        p = re.sub(r'[*_`#>|-]', '', p).strip()
        if len(p) > 25 and not p.startswith(':::') and '|' not in p:
            return p.replace('\n', ' ')
    return ''

def clip(s, n=155):
    s = re.sub(r'\s+', ' ', s).strip()
    if len(s) <= n: return s
    cut = s[:n]
    return cut[:max(cut.rfind(' '), 60)].rstrip('،,.') + '…'

def migrate(path):
    t = path.read_text(encoding='utf8')
    fm, body = parse_fm(t)
    cat, code = path.parent.parent.name, path.parent.name
    title = fm['title']
    stats = collections.Counter()
    body = body.replace('\r\n', '\n')
    body = re.sub(r'^# .*\n', '', body, count=1, flags=re.M) if re.match(r'\s*# ', body) else body  # H1 اول = عنوان صفحه
    body = re.sub(r'^# ', '## ', body, flags=re.M)          # بقیه H1 ها => H2
    body = re.sub(r'^-{3,}\s*$', '', body, flags=re.M)       # خط‌های جداکننده
    legacy_html = bool(re.search(r'<div class="(?!card")', body))
    if not legacy_html:
        body = body.replace('<div class="card">', '::::card').replace('</div>', '::::')
    # توضیح مهم / اطلاعات کلی => callout
    def sec_to_callout(name, typ, label):
        nonlocal body
        pat = re.compile(rf'^## {name}\s*\n(.*?)(?=^## |^::::|\Z)', re.S | re.M)
        m = pat.search(body)
        if m and m.group(1).strip():
            body = body[:m.start()] + f':::{typ}[{label}]\n{m.group(1).strip()}\n:::\n\n' + body[m.end():]
            stats[typ] += 1
    sec_to_callout('اطلاعات کلی', 'note', 'اطلاعات کلی')
    sec_to_callout('توضیح مهم', 'info', 'توضیح مهم')
    # فوتر تایید دستی
    m = re.search(r'\*\*نیاز به تایید دستی شما:?\*\*:?\s*(.*)\Z', body, re.S)
    if m:
        txt = m.group(1).strip()
        body = body[:m.start()].rstrip() + '\n'
        if txt and not re.match(r'^(ندارد|ندارد\.)$', txt):
            body += f'\n:::warning[نیاز به تایید دستی]\n{txt}\n:::\n'; stats['verify'] += 1
    body, n = admonitions(body)
    stats['adm'] += n
    body = re.sub(r'\n{3,}', '\n\n', body).strip() + '\n'
    # توضیح سئو
    desc = ''
    for key in ('توضیح مهم', 'معرفی خدمت'):
        mm = re.search(rf'\[{key}\]\n(.*?)\n:::|## {key}\s*\n(.*?)(?=\n##|\n::::|\Z)', body, re.S)
        if mm: desc = first_paragraph(mm.group(1) or mm.group(2))
        if desc: break
    docs = []
    md = re.search(r'^## [^\n]*مدارک[^\n]*\n(.*?)(?=^## |\Z)', body, re.S | re.M)
    if md:
        for l in md.group(1).split('\n'):
            mm = re.match(r'^\s*[-*]\s*(?:\[.\]\s*)?(.+)$', l)
            if mm and len(docs) < 3:
                docs.append(short(mm.group(1)))
    steps = 0
    ms = re.search(r'^## [^\n]*مراحل[^\n]*\n(.*?)(?=^## |\Z)', body, re.S | re.M)
    if ms: steps = len(re.findall(r'^\s*\d+[.)]\s', ms.group(1), re.M))
    portal = fm.get('portal', '')
    if not desc:
        desc = f'راهنمای گام‌به‌گام {title}' + (f' در {portal}' if portal else '')
        if docs: desc += '. مدارک لازم: ' + '، '.join(docs[:2]) + (' و ' + docs[2] if len(docs) > 2 else '') + '؛ همراه با مراحل و خطاهای رایج.'
        else: desc += ': مدارک لازم، مراحل انجام کار و نکات مهم.'
    if not legacy_html and (docs or steps):
        bits = []
        if portal: bits.append(f'این خدمت از طریق **{portal}** انجام می‌شود')
        if docs: bits.append(f'مدارک اصلی: {"، ".join(docs)}')
        if steps: bits.append(f'در **{fa(steps)} مرحله** انجام می‌شود')
        body = f':::summary[خلاصه سریع]\n{"؛ ".join(bits)}.\n:::\n\n' + body
        stats['summary'] += 1
    related = sorted(set(re.findall(r'\b[A-Z]{2,4}-\d{3}\b', re.search(r'## [^\n]*مرتبط.*', body, re.S).group(0)))) if re.search(r'## [^\n]*مرتبط', body) else []
    related = [r for r in related if r != code]
    dst = DST / cat / code / 'index.md'
    cover = ''
    if dst.exists():
        old = dst.read_text(encoding='utf8')
        for k in ('cover', 'coverAlt'):
            mm = re.search(rf'^{k}: .*$', old, re.M)
            if mm: cover += mm.group(0) + '\n'
    q = lambda s: '"' + s.replace('"', '\\"') + '"'
    head = [f'title: {q(title)}', f'description: {q(clip(desc))}', f'category: {q(cat)}', f'code: {q(code)}',
            f'priority: {q(fm.get("priority","B"))}', f'portal: {q(fm.get("portal",""))}' if fm.get('portal') else None,
            f'season: {q(fm.get("season","Always"))}', f'difficulty: {q(fm["difficulty"])}' if fm.get('difficulty') else None,
            f'status: {q(fm.get("status","Ready"))}']
    if legacy_html: head.append('draft: true')
    if related: head.append('related: [' + ', '.join(q(r) for r in related) + ']')
    out = '---\n' + '\n'.join(h for h in head if h) + '\n' + cover + '---\n\n' + body
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(out, encoding='utf8')
    if legacy_html:
        stats['legacy_html_draft'] += 1
        print('⚠️  پیش‌نویس (HTML قدیمی، نیاز به بازنویسی دستی):', code)
    return stats

total = collections.Counter(); n = 0
for p in sorted(SRC.glob('*/*/index.md')):
    total += migrate(p); n += 1
print(f'{n} فایل مهاجرت شد', dict(total))
