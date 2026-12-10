// لینک‌های داخلی متن راهنماها را درست می‌کند:
//  - [متن](../BNK-005) یا [متن](BNK-005)  →  /<base>/guides/banking/bnk-005/
//  - [متن](/guides/...)  →  با base گیت‌هاب (مثلا /cafinetyar-docs) ترکیب می‌شود
import fs from 'node:fs';
import path from 'node:path';
import { visit } from 'unist-util-visit';

export default function remarkGuideLinks({ base = '/' } = {}) {
  const root = path.resolve('src/content/guides');
  const byCode = new Map();
  for (const cat of fs.readdirSync(root)) {
    const d = path.join(root, cat);
    if (!fs.statSync(d).isDirectory()) continue;
    for (const code of fs.readdirSync(d)) byCode.set(code.toUpperCase(), cat);
  }
  const b = base.replace(/\/$/, '');
  return (tree) => {
    visit(tree, 'link', (node) => {
      const u = node.url || '';
      const m = u.match(/^(?:\.\.?\/)*([A-Za-z]{2,5}-\d{3})\/?(#.*)?$/);
      if (m && byCode.has(m[1].toUpperCase())) {
        node.url = `${b}/guides/${byCode.get(m[1].toUpperCase())}/${m[1].toLowerCase()}/${m[2] ?? ''}`;
      } else if (u.startsWith('/') && !u.startsWith('//') && b && !u.startsWith(b + '/')) {
        node.url = b + u;
      }
    });
  };
}
