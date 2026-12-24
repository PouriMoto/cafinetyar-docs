// فهرست فایل‌هایی که خودِ داشبورد دست‌شان زده (پایه‌ی «ارسال به گیت‌هاب»)
import path from 'node:path';
import { DATA } from './store.mjs';
import { readJson, writeJson, nowIso } from './util.mjs';

const FILE = path.join(DATA, 'touched.json');
export const listTouched = () => readJson(FILE, {});
export function addTouched(paths, actor) {
  const t = listTouched();
  for (const p of paths) t[p] = { at: nowIso(), by: actor };
  writeJson(FILE, t);
}
export function clearTouched(paths) {
  const t = listTouched();
  for (const p of paths) delete t[p];
  writeJson(FILE, t);
}
