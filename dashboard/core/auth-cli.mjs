// مدیریت کاربران مجاز (برای توسعه‌دهنده/ادمین فنی؛ کاربر عادی از خودِ داشبورد رمز را عوض می‌کند)
//   node core/auth-cli.mjs list
//   node core/auth-cli.mjs set 09123456789        ← رمز را می‌پرسد (کاربر تازه را هم اضافه می‌کند)
//   node core/auth-cli.mjs remove 09123456789
import readline from 'node:readline/promises';
import path from 'node:path';
import { DATA } from './store.mjs';
import { loadUsers, setPassword } from './auth.mjs';
import { normalizeMobile, readJson, writeJson, maskMobile } from './util.mjs';

const [cmd, mobileArg] = process.argv.slice(2);
if (cmd === 'list') { for (const u of loadUsers().users) console.log(maskMobile(u.mobile), u.changedAt ?? ''); }
else if (cmd === 'set') {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const pw = process.env.DASH_PW || await rl.question('رمز تازه (حداقل ۸ نویسه): ');
  rl.close();
  if (String(pw).length < 8) { console.error('رمز خیلی کوتاه است'); process.exit(1); }
  setPassword(mobileArg, pw, { initial: !!process.env.DASH_INITIAL }); console.log('✅ ذخیره شد.');
} else if (cmd === 'remove') {
  const f = path.join(DATA, 'auth.json'); const db = readJson(f, { users: [] }); const m = normalizeMobile(mobileArg);
  db.users = db.users.filter((u) => u.mobile !== m); writeJson(f, db, 0o600); console.log('✅ حذف شد.');
} else console.log('استفاده: list | set <موبایل> | remove <موبایل>');
