// لینک‌های داخلی متن راهنماها را درست می‌کند:
//  - [متن](../BNK-005) یا [متن](BNK-005)  →  /<base>/guides/banking/bnk-005/
//  - [متن](/guides/...)  →  با base گیت‌هاب (مثلا /cafinetyar-docs) ترکیب می‌شود
import fs from 'node:fs';
import path from 'node:path';
import { visit } from 'unist-util-visit';

export default function remarkGuideLinks({ base = '/', features = {} } = {}) {
  const root = path.resolve('src/content/guides');
  const byCode = new Map();
  for (const cat of fs.readdirSync(root)) {
    const d = path.join(root, cat);
    if (!fs.statSync(d).isDirectory()) continue;
    for (const code of fs.readdirSync(d)) byCode.set(code.toUpperCase(), cat);
  }
  const b = base.replace(/\/$/, '');
  return (tree) => {
    visit(tree, 'link', (node, index, parent) => {
      const u = node.url || '';
      // لینک به بخش خاموش (قوانین/مقاله‌ها) ← فقط متن بماند، لینک شکسته نشود
      const off = (/^(?:\.\.?\/)*a\/[a-z0-9-]+/.test(u) && features.articles === false) || (/^(?:\.\.?\/)*LAW-[A-Z]{2,4}/i.test(u) && features.laws === false);
      if (off && parent && typeof index === 'number') { parent.children.splice(index, 1, ...node.children); return index; }
      const am = u.match(/^(?:\.\.?\/)*a\/([a-z0-9-]+)\/?(#.*)?$/);   // [متن](../a/slug) → /articles/slug/
      if (am) { node.url = `${b}/articles/${am[1]}/${am[2] ?? ''}`; return; }
      const lm = u.match(/^(?:\.\.?\/)*(LAW-[A-Z]{2,4}(?:-\d{3})?)\/?(#.*)?$/i);   // [متن](../LAW-TAX-186) → /laws/law-tax-186/
      if (lm) { node.url = `${b}/laws/${lm[1].toLowerCase()}/${lm[2] ?? ''}`; return; }
      const m = u.match(/^(?:\.\.?\/)*([A-Za-z]{2,5}-\d{3})\/?(#.*)?$/);
      if (m && byCode.has(m[1].toUpperCase())) {
        node.url = `${b}/guides/${byCode.get(m[1].toUpperCase())}/${m[1].toLowerCase()}/${m[2] ?? ''}`;
      } else if (u.startsWith('/') && !u.startsWith('//') && b && !u.startsWith(b + '/')) {
        node.url = b + u;
      }
    });
  };
}
