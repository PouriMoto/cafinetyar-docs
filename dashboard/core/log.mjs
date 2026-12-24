// لاگ ماشین‌خوان (JSON Lines) + خوانش برای صفحه‌ی «کارهای من»
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './store.mjs';
import { nowIso, rid } from './util.mjs';

export const LOG_SCHEMA = 1;
const FILE = path.join(DATA, 'log.jsonl');

// actor: «user:0917***9245» | «dashboard» | «external»
export function logEvent(e) {
  const rec = { v: LOG_SCHEMA, id: rid(4), time: nowIso(), ...e };
  try { fs.appendFileSync(FILE, JSON.stringify(rec) + '\n'); } catch { /* لاگ نباید کار را بشکند */ }
  return rec;
}

export function readLog({ limit = 200, itemCode, action } = {}) {
  let lines = [];
  try { lines = fs.readFileSync(FILE, 'utf8').split('\n').filter(Boolean); } catch { return []; }
  const out = [];
  for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
    try {
      const r = JSON.parse(lines[i]);
      if (itemCode && r.itemCode !== itemCode) continue;
      if (action && r.action !== action) continue;
      out.push(r);
    } catch { /* خط خراب */ }
  }
  return out;
}
