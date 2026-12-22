// زیر هر مرحله، عکس و نکته (💡 / ⚠️) را از فرانت‌مَتر `steps` می‌گذارد.
// مرحله‌ها را با همان قاعده lib-steps.mjs می‌شمارد: هر <li> در <ol> یا <section class="step"> زیر ## «مراحل».
const HINT = {
  tip: { emoji: '💡', label: 'نکته' },
  danger: { emoji: '⚠️', label: 'هشدار' },
};

const el = (tagName, properties = {}, children = []) => ({ type: 'element', tagName, properties, children });
const txt = (value) => ({ type: 'text', value });
const textOf = (n) => (n.type === 'text' ? n.value : (n.children || []).map(textOf).join(''));
const hasClass = (n, c) => [].concat(n.properties?.className ?? []).includes(c);

export default function rehypeGuideSteps() {
  return (tree, file) => {
    const fm = file.data?.astro?.frontmatter;
    const list = Array.isArray(fm?.steps) ? fm.steps : [];
    if (!list.length) return;
    const byN = new Map(list.map((s) => [Number(s.n), s]));
    let inSteps = false;
    let n = 0;

    const media = (s) => {
      const kids = [];
      if (s.image) {
        // عکس‌هایی که از فرانت‌مَتر می‌آیند در فهرست تصویرهای Astro نیستند؛ ثبتشان می‌کنیم تا بهینه (webp، اندازه‌های مختلف) شوند
        const a = (file.data.astro ??= {});
        const lip = (a.localImagePaths ??= []);
        if (!lip.includes(String(s.image))) lip.push(String(s.image));
        kids.push(el('figure', { className: ['step-fig'] }, [
          el('img', { src: String(s.image), alt: s.alt ?? '', loading: 'lazy', decoding: 'async' }),
        ]));
      }
      else if (s.imageUrl && /^https:\/\//.test(String(s.imageUrl))) {
        // عکس بیرونی: بهینه‌سازی Astro ندارد، فقط لینک مستقیم؛ بدون ارسال referrer
        kids.push(el('figure', { className: ['step-fig'] }, [
          el('img', { src: String(s.imageUrl), alt: s.alt ?? '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' }),
        ]));
      }
      const h = s.hint && HINT[s.hint.type];
      if (h && s.hint.text) {
        kids.push(el('aside', { className: ['step-hint', `step-hint-${s.hint.type}`], role: 'note' }, [
          el('span', { className: ['step-hint-ic'], ariaHidden: 'true' }, [txt(h.emoji)]),
          el('span', {}, [el('b', {}, [txt(h.label + ': ')]), txt(s.hint.text)]),
        ]));
      }
      return kids.length ? el('div', { className: ['step-media'] }, kids) : null;
    };

    const walk = (node) => {
      for (const ch of node.children || []) {
        if (ch.type !== 'element') continue;
        if (ch.tagName === 'h2') { inSteps = /مراحل/.test(textOf(ch)); continue; }
        if (!inSteps) { if (ch.children?.length) walk(ch); continue; }
        if (ch.tagName === 'ol') {
          for (const li of ch.children.filter((c) => c.type === 'element' && c.tagName === 'li')) {
            n += 1;
            const m = byN.has(n) && media(byN.get(n));
            if (m) li.children.push(m);
          }
          continue;
        }
        if (ch.tagName === 'section' && hasClass(ch, 'step')) {
          n += 1;
          const m = byN.has(n) && media(byN.get(n));
          if (m) ch.children.push(m);
          continue;
        }
        if (ch.children?.length) walk(ch);
      }
    };
    walk(tree);
  };
}
