#!/usr/bin/env python3
"""
نشست ۱۴F — پیشنهاد لینک داخلی بین مقاله‌ها، خدمات (راهنماها) و قوانین، بر اساس هم‌پوشانی کلمه‌ها.
اجرا:  python3 scripts/suggest_links.py [slug یا کد ...]   ← بدون ورودی، همه مقاله‌ها
خروجی: چاپ ۶ پیشنهاد برتر برای هر مورد (راهنما / قانون / مقاله) با فرمت لینک مارک‌داون.
"""
import re, glob, os, sys, collections, math
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
STOP = set('و در به از که را این آن با برای یا تا چه چیست چگونه یک نحوه ثبت نام سامانه خدمات راهنما قانون ماده'.split())
def toks(s): return [w for w in re.findall(r'[\u0600-\u06FFA-Za-z]{3,}', s.replace('\u200c', ' ')) if w not in STOP]
def fm_get(fm, k):
    m = re.search(rf'^{k}:\s*"?(.*?)"?\s*$', fm, re.M); return m.group(1) if m else ''
items = []
for kind, pat in (('guide', 'guides/*/*/index.md'), ('law', 'laws/*.md'), ('article', 'articles/*.md')):
    for f in glob.glob(f'{ROOT}/src/content/{pat}'):
        t = open(f, encoding='utf8').read(); m = re.match(r'---\n(.*?)\n---', t, re.S); fm = m.group(1)
        code = fm_get(fm, 'code'); title = fm_get(fm, 'title').split('؛')[0]
        extra = fm_get(fm, 'quickAnswer') + ' ' + ' '.join(re.findall(r'"([^"]+)"', (re.search(r'^keywords:\s*\[(.*?)\]', fm, re.M) or [None, ''])[1]))
        slug = fm_get(fm, 'slug')
        link = {'guide': f'[{title}](../{code})', 'law': f'[{title}](../{code})', 'article': f'[{title}](../a/{slug})'}[kind]
        items.append(dict(kind=kind, code=code, slug=slug, title=title, link=link, tf=collections.Counter(toks(title) * 3 + toks(extra))))
df = collections.Counter(w for i in items for w in set(i['tf']))
N = len(items)
def sim(a, b):
    common = set(a['tf']) & set(b['tf'])
    return sum(math.log(N / df[w]) * min(a['tf'][w], b['tf'][w]) for w in common)
want = sys.argv[1:]
for a in items:
    if want and a['slug'] not in want and a['code'] not in want: continue
    if not want and a['kind'] != 'article': continue
    best = sorted(((sim(a, b), b) for b in items if b is not a), key=lambda x: -x[0])
    picks, kinds = [], collections.Counter()
    top = best[0][0] if best else 0
    for s, b in best:
        if s < max(4, 0.4 * top) or kinds[b['kind']] >= 3: continue
        picks.append((s, b)); kinds[b['kind']] += 1
        if len(picks) == 6: break
    print(f"\n## {a['code']} — {a['title']}")
    for s, b in picks: print(f"  {b['kind']:7} {s:5.1f}  {b['link']}")
