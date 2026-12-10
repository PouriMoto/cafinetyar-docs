// ابزارهای مشترک اسکرپر: خواندن تنظیمات، دانلود مودبانه، robots.txt، sitemap
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SCRAPED = path.join(ROOT, 'scraped');
export const DRAFTS = path.join(ROOT, 'drafts');

export const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'scraper/sources.json'), 'utf8'));

export function getSource(name, baseOverride) {
  const s = config.sources[name];
  if (!s) throw new Error(`منبع «${name}» در scraper/sources.json نیست. گزینه‌ها: ${Object.keys(config.sources).join(', ')}`);
  return { name, ...config.defaults, ...s, baseUrl: (baseOverride || s.baseUrl).replace(/\/$/, '') };
}

export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      if (v !== undefined) out[k] = v;
      else if (argv[i + 1] && !argv[i + 1].startsWith('--')) out[k] = argv[++i];
      else out[k] = true;
    } else out._.push(a);
  }
  return out;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);

export function slugFromUrl(u) {
  const x = new URL(u);
  let p = decodeURIComponent(x.pathname).replace(/^\/|\/$/g, '');
  p = p.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/-+/g, '-');
  return (p || 'home').slice(0, 80) + '-' + sha1(u).slice(0, 6);
}

let lastHit = 0;
export async function politeFetch(url, src) {
  const wait = src.delayMs - (Date.now() - lastHit);
  if (wait > 0) await sleep(wait);
  lastHit = Date.now();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), src.timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': src.userAgent, 'accept-language': 'fa,en;q=0.8', accept: 'text/html,application/xml;q=0.9,*/*;q=0.5' },
      signal: ctrl.signal,
      redirect: 'follow',
    });
    return { ok: res.ok, status: res.status, text: res.ok ? await res.text() : '', url: res.url };
  } catch (e) {
    return { ok: false, status: 0, text: '', error: e.name === 'AbortError' ? 'timeout' : e.message, url };
  } finally {
    clearTimeout(t);
  }
}

// robots.txt ساده: فقط بخش User-agent: * و خطوط Disallow
export async function loadRobots(src) {
  if (!src.respectRobots) return () => true;
  const r = await politeFetch(src.baseUrl + '/robots.txt', src);
  if (!r.ok) return () => true;
  const rules = [];
  let applies = false;
  for (const raw of r.text.split(/\r?\n/)) {
    const line = raw.split('#')[0].trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (key === 'user-agent') applies = m[2].trim() === '*';
    else if (applies && key === 'disallow' && m[2].trim()) rules.push(m[2].trim());
  }
  return (url) => {
    const p = new URL(url).pathname;
    return !rules.some((rule) => p.startsWith(rule.replace(/\*.*$/, '')));
  };
}

const locs = (xml) => [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*<\/loc>/g)].map((m) => m[1]);

export async function discoverUrls(src) {
  const found = new Set();
  const seenMaps = new Set();
  async function readMap(u, depth) {
    if (seenMaps.has(u) || depth > 2) return;
    seenMaps.add(u);
    const r = await politeFetch(u, src);
    if (!r.ok) return;
    const isIndex = /<sitemapindex/i.test(r.text);
    for (const l of locs(r.text)) {
      if (isIndex || /\.xml(\?|$)/i.test(l)) await readMap(l, depth + 1);
      else found.add(l);
    }
  }
  for (const m of src.sitemaps) {
    await readMap(src.baseUrl + m, 0);
    if (found.size) break;
  }
  return [...found];
}

export function filterUrls(urls, src) {
  const host = new URL(src.baseUrl).host.replace(/^www\./, '');
  const inc = src.include.map((r) => new RegExp(r));
  const exc = src.exclude.map((r) => new RegExp(r, 'i'));
  return [...new Set(urls)].filter((u) => {
    let x;
    try { x = new URL(u); } catch { return false; }
    if (x.host.replace(/^www\./, '') !== host) return false;
    if (x.pathname === '/' || x.pathname === '') return false;
    if (exc.some((r) => r.test(u))) return false;
    if (inc.length && !inc.some((r) => r.test(u))) return false;
    return true;
  });
}

export const writeJson = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
};
export const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
