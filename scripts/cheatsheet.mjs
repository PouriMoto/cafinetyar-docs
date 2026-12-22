// چیت‌شیت دستورها: docs/COMMANDS.md را از tools/commands.json می‌سازد.
//   npm run cheatsheet            ← بازسازی
//   npm run cheatsheet -- --check ← فقط بررسی می‌کند همه دستورهای package.json ردیف دارند (preflight هم می‌زند)
import fs from 'node:fs';
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const data = JSON.parse(fs.readFileSync('tools/commands.json', 'utf8'));
const documented = new Set(data.groups.flatMap((g) => g.items.map((i) => i.script)));
const missing = Object.keys(pkg.scripts).filter((s) => !documented.has(s));
const extra = [...documented].filter((s) => !pkg.scripts[s]);
if (missing.length || extra.length) {
  if (missing.length) console.error(`❌ در tools/commands.json ردیف ندارند: ${missing.join('، ')}`);
  if (extra.length) console.error(`❌ در package.json نیستند: ${extra.join('، ')}`);
  console.error('ردیف را اضافه/حذف کنید و دوباره «npm run cheatsheet» بزنید.'); process.exit(1);
}
if (process.argv.includes('--check')) { console.log(`✅ چیت‌شیت کامل است (${documented.size} دستور)`); process.exit(0); }

const L = ['# چیت‌شیت دستورها', '', '> ساخته‌شده خودکار از `tools/commands.json` با `npm run cheatsheet`. این فایل را دستی ویرایش نکنید.',
  '> همه دستورها را در پوشه پروژه (کنار `package.json`) بزنید. دستور دارای `--` یعنی بعدش گزینه‌ها می‌آیند.', ''];
for (const g of data.groups) {
  L.push(`## ${g.title}`, '', '| دستور | کار | مثال |', '|---|---|---|');
  for (const i of g.items) L.push(`| \`npm run ${i.script}\` | ${i.what}${i.note ? `<br><small>💡 ${i.note}</small>` : ''} | ${i.example.split('·').map((x) => `\`${x.trim().replace(/\|/g, '\\|')}\``).join('<br>')} |`);
  L.push('');
}
L.push('## ابزارهای بدون دستور', '');
for (const t of data.tools) L.push(`- **${t.title}** (\`${t.path}\`): ${t.what}`);
L.push('', '## گیت', '', ...data.git.map((x) => `- \`${x.cmd}\` — ${x.what}`), '', `> ${data.after}`, '');
fs.writeFileSync('docs/COMMANDS.md', L.join('\n'));
console.log(`✅ docs/COMMANDS.md ساخته شد (${documented.size} دستور)`);
