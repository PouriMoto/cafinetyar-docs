// ابزار مشترک: تار کردن، کادر، فلش و شماره روی عکس. مختصات نسبی (۰ تا ۱) است.
import { h } from './lib.js';

export function annotator(img, canvas, marks, { enabled = () => true } = {}) {
  let tool = 'blur', drag = null;
  const history = [];
  const remember = () => history.push(marks.map((m) => ({ ...m })));
  const back = () => { if (!history.length) return; marks.length = 0; marks.push(...history.pop()); redraw(); };
  // Ctrl+Z (با کیبورد فارسی هم)؛ داخل کادر متن، همان برگشت معمولی متن کار می‌کند
  let shown = false;
  const onKey = (e) => {
    if (!canvas.isConnected) { if (shown) document.removeEventListener('keydown', onKey); return; }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey && !e.target.closest?.('textarea,input[type=text],input[type=url]')) { e.preventDefault(); e.stopPropagation(); back(); }
  };
  document.addEventListener('keydown', onKey);
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const pt = (e) => { const b = canvas.getBoundingClientRect(); return { x: clamp((e.clientX - b.left) / b.width), y: clamp((e.clientY - b.top) / b.height) }; };
  const shape = (a, b) => (tool === 'arrow' ? { kind: 'arrow', x: a.x, y: a.y, x2: b.x, y2: b.y }
    : { kind: tool, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) });
  function redraw(cur) {
    shown ||= canvas.isConnected;
    const W = img.clientWidth || 1, H = img.clientHeight || 1; canvas.width = W; canvas.height = H;
    const c = canvas.getContext('2d'); let n = 0;
    for (const m of [...marks, ...(cur ? [cur] : [])]) {
      const x = m.x * W, y = m.y * H;
      c.lineWidth = 3; c.strokeStyle = c.fillStyle = '#e11d48';
      if (m.kind === 'arrow') {
        const x2 = m.x2 * W, y2 = m.y2 * H, a = Math.atan2(y2 - y, x2 - x);
        c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke();
        c.beginPath(); c.moveTo(x2, y2); for (const d of [-0.45, 0.45]) c.lineTo(x2 - 14 * Math.cos(a + d), y2 - 14 * Math.sin(a + d)); c.fill();
      } else if (m.kind === 'num') {
        c.beginPath(); c.arc(x, y, 13, 0, 2 * Math.PI); c.fill();
        c.fillStyle = '#fff'; c.font = 'bold 15px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(++n), x, y);
      } else if (m.kind === 'crop') {
        c.fillStyle = 'rgba(0,0,0,.55)'; c.beginPath(); c.rect(0, 0, W, H); c.rect(x, y, m.w * W, m.h * H); c.fill('evenodd'); c.strokeStyle = '#fbbf24'; c.setLineDash([8, 5]); c.strokeRect(x, y, m.w * W, m.h * H); c.setLineDash([]);
      } else if (m.kind === 'box') c.strokeRect(x, y, m.w * W, m.h * H);
      else { c.fillStyle = 'rgba(30,41,59,.75)'; c.fillRect(x, y, m.w * W, m.h * H); }
    }
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!enabled()) return;
    if (tool === 'num') { remember(); marks.push({ kind: 'num', ...pt(e) }); return redraw(); }
    canvas.setPointerCapture(e.pointerId); drag = pt(e);
  });
  canvas.addEventListener('pointermove', (e) => { if (drag) redraw(shape(drag, pt(e))); });
  canvas.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const p = pt(e), dx = Math.abs(p.x - drag.x), dy = Math.abs(p.y - drag.y);
    if (tool === 'arrow' ? Math.hypot(dx, dy) > 0.03 : dx > 0.01 && dy > 0.01) {
      remember();
      if (tool === 'crop') { const i = marks.findIndex((m) => m.kind === 'crop'); if (i >= 0) marks.splice(i, 1); }
      marks.push(shape(drag, p));
    }
    drag = null; redraw();
  });
  canvas.addEventListener('pointercancel', () => { drag = null; redraw(); });

  const buttons = [['blur', 'تار'], ['box', 'کادر'], ['arrow', 'فلش'], ['num', 'شماره'], ['crop', 'برش']].map(([k, label]) =>
    h('button', { type: 'button', class: `btn sm${k === tool ? ' primary' : ''}`, 'aria-pressed': String(k === tool), onClick: () => {
      tool = k; buttons.forEach((b) => { const on = b === buttons.find((x) => x.textContent === label); b.classList.toggle('primary', on); b.setAttribute('aria-pressed', String(on)); });
    } }, label));
  const toolbar = h('div', { class: 'col', style: 'margin:.6rem 0' },
    h('div', { class: 'row' }, buttons,
      h('button', { type: 'button', class: 'btn sm', onClick: back }, 'برگرداندن (Ctrl+Z)'),
      h('button', { type: 'button', class: 'btn sm', onClick: () => { remember(); marks.length = 0; redraw(); } }, 'پاک کردن همه')),
    h('p', { class: 'hint', style: 'margin:0' }, 'تار، کادر، فلش و برش: روی عکس بکشید. شماره: یک بار لمس کنید. کد ملی، موبایل و رمز را حتماً «تار» کنید (کادر چیزی را پنهان نمی‌کند).'));
  return { toolbar, redraw: () => redraw() };
}
