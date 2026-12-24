// تاریخ شمسی «۱۴۰۵/۰۹/۲۱» ← میلادی «2026-12-12» (گوگل در dateModified فقط میلادی ISO می‌پذیرد)
const persian = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });

export function toIsoDate(value) {
  const s = String(value ?? '').replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).trim();
  const m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(s);
  if (!m) return undefined;
  const [y, mo, d] = m.slice(1).map(Number);
  if (y > 1700) return `${m[1]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const doy = mo <= 6 ? (mo - 1) * 31 + d : 186 + (mo - 7) * 30 + d;
  for (const shift of [0, -1, 1, -2, 2]) {
    const g = new Date(Date.UTC(y + 621, 2, 21 + doy - 1 + shift));
    const p = Object.fromEntries(persian.formatToParts(g).map((x) => [x.type, parseInt(x.value, 10)]));
    if (p.year === y && p.month === mo && p.day === d) return g.toISOString().slice(0, 10);
  }
  return undefined;
}
