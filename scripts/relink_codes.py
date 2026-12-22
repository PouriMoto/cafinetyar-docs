#!/usr/bin/env python3
"""لینک‌سازی داخلی: کدهای خدمت داخل متن (مثل BUS-016) را به لینک تبدیل می‌کند؛ کدهای ناموجود را حذف می‌کند و related را کامل می‌کند.
اجرا: python3 scripts/relink_codes.py [--apply]"""
import re, glob, os, sys, json
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
APPLY = '--apply' in sys.argv
G = {}
for f in glob.glob(f'{ROOT}/src/content/guides/*/*/index.md'):
    t = open(f, encoding='utf8').read()
    m = re.match(r'---\n(.*?)\n---\n?(.*)$', t, re.S)
    fm, body = m.group(1), m.group(2)
    code = re.search(r'^code:\s*"?(.*?)"?\s*$', fm, re.M).group(1)
    title = re.search(r'^title:\s*"?(.*?)"?\s*$', fm, re.M).group(1)
    G[code] = dict(f=f, fm=fm, body=body, title=title.split('؛')[0].split(':')[0].strip())
changed = 0
for code, g in sorted(G.items()):
    prot = []
    def p(m): prot.append(m.group(0)); return f'\u0001{len(prot)-1}\u0001'
    b = re.sub(r'\]\([^)]*\)', p, g['body'])
    found = []
    def rep(m):
        c = m.group(1)
        if c == code: return '\u0002'
        if c in G:
            if c not in found: found.append(c)
            return f"[{G[c]['title']}](../{c})"
        return '\u0002'
    b = re.sub(r'(?<![\w-])([A-Z]{2,5}-\d{3})(?![\w-])', rep, b)
    b = re.sub(r'\s*\(\s*(?:مرتبط با\s*)?\u0002(?:\s*[/،]\s*\u0002)*\s*\)', '', b)
    b = re.sub(r'\s*[/،]\s*\u0002', '', b)
    b = b.replace('\u0002', 'خدمت مرتبط')
    b = re.sub(r'\u0001(\d+)\u0001', lambda m: prot[int(m.group(1))], b)
    fm = g['fm']
    rel_m = re.search(r'^related:\s*\[(.*?)\]\s*$', fm, re.M)
    rel = [x.strip().strip('"\'') for x in rel_m.group(1).split(',') if x.strip()] if rel_m else []
    for c in found:
        if c not in rel: rel.append(c)
    rel = [r for r in rel if r in G and r != code][:6]
    new_rel = 'related: [' + ', '.join(f'"{r}"' for r in rel) + ']'
    if rel_m: fm2 = fm.replace(rel_m.group(0), new_rel if rel else '')
    elif rel: fm2 = re.sub(r'(^status:.*$)', r'\1\n' + new_rel, fm, count=1, flags=re.M)
    else: fm2 = fm
    fm2 = re.sub(r'\n\n+', '\n', fm2)
    if b != g['body'] or fm2 != fm:
        changed += 1
        if APPLY: open(g['f'], 'w', encoding='utf8').write('---\n' + fm2 + '\n---\n' + ('\n' if not b.startswith('\n') else '') + b)
print(('اعمال شد' if APPLY else 'پیش‌نمایش') + f': {changed} مقاله تغییر می‌کند.')
