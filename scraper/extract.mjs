// استخراج ساختار از HTML: عنوان، سرفصل‌ها، مراحل، سؤال‌ها، تصاویر و سامانه‌های ذکرشده
import * as cheerio from 'cheerio';
import { sha1 } from './lib.mjs';

const NOISE = 'script,style,noscript,nav,header,footer,aside,form,iframe,svg,button,.comments,#comments,.sidebar,.widget,.ads,.advert,.share,.related,.breadcrumb,.breadcrumbs,.toc,#toc,.ez-toc-container,.wp-block-buttons';
const FA = '۰۱۲۳۴۵۶۷۸۹';
const clean = (s) => (s || '').replace(/\s+/g, ' ').replace(/\u200c{2,}/g, '\u200c').trim();
const normDigits = (s) => s.replace(/\d/g, (d) => FA[+d]);

export function extract(html, pageUrl, src) {
  const $ = cheerio.load(html);
  const meta = (n) => $(`meta[property="${n}"],meta[name="${n}"]`).attr('content') || '';

  const title = clean($('h1').first().text()) || clean(meta('og:title')) || clean($('title').text());
  const description = clean(meta('description') || meta('og:description'));
  const canonical = $('link[rel="canonical"]').attr('href') || pageUrl;
  const published = meta('article:published_time') || $('time[datetime]').first().attr('datetime') || '';
  const modified = meta('article:modified_time') || '';

  $(NOISE).remove();
  let root = null, best = 0;
  for (const sel of src.content) {
    const el = $(sel).first();
    const len = el.length ? clean(el.text()).length : 0;
    if (len > 300) { root = el; break; }
    if (len > best) { best = len; root = el; }
  }
  if (!root || !root.length) root = $('body');

  const headings = [];
  root.find('h1,h2,h3,h4').each((_, el) => {
    const text = clean($(el).text());
    if (text) headings.push({ level: +el.tagName[1], text });
  });

  // مراحل: لیست‌های شماره‌دار + عنوان‌هایی که با «مرحله/گام/عدد» شروع می‌شوند
  const steps = [];
  root.find('ol').each((_, ol) => {
    const items = $(ol).children('li').map((__, li) => clean($(li).text())).get().filter(Boolean);
    if (items.length >= 2) steps.push({ source: 'ol', items });
  });
  const stepHeads = headings.filter((h) => /^(مرحله|گام|قدم|step|[0-9۰-۹]+\s*[-.)–])/i.test(h.text));
  if (stepHeads.length >= 2) steps.push({ source: 'headings', items: stepHeads.map((h) => h.text) });

  const faq = headings.filter((h) => /[؟?]$/.test(h.text)).map((h) => h.text);

  const tables = [];
  root.find('table').each((_, t) => {
    const rows = $(t).find('tr').map((__, tr) => [$(tr).find('th,td').map((___, c) => clean($(c).text())).get()]).get();
    if (rows.length) tables.push(rows);
  });

  const images = [];
  root.find('img').each((_, im) => {
    const raw = $(im).attr('data-src') || $(im).attr('src') || '';
    if (!raw || raw.startsWith('data:')) return;
    try { images.push({ src: new URL(raw, pageUrl).href, alt: clean($(im).attr('alt')) }); } catch {}
  });

  // سامانه‌های ذکرشده: لینک‌های بیرونی (معمولاً gov.ir / ir)
  const ownHost = new URL(src.baseUrl).host.replace(/^www\./, '');
  const portals = new Set();
  root.find('a[href]').each((_, a) => {
    try {
      const h = new URL($(a).attr('href'), pageUrl).host.replace(/^www\./, '');
      if (h && h !== ownHost) portals.add(h);
    } catch {}
  });
  (root.text().match(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:gov|ac|org|co)?\.?ir\b/gi) || []).forEach((h) => portals.add(h.toLowerCase()));

  const text = normDigits(clean(root.text()));
  return {
    url: pageUrl, canonical, title, description, published, modified,
    headings, steps, faq, tables, images, portals: [...portals].slice(0, 30),
    wordCount: text ? text.split(' ').length : 0,
    text, hash: sha1(text),
  };
}
