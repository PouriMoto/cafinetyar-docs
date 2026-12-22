// ثبت کلیک‌ها و خطاها (بدون مقدار کادرها) در dashboard/.data/ui-trace.log
const send = (line) => fetch('/api/trace', { method: 'POST', headers: { 'x-requested-with': 'dashboard', 'content-type': 'application/json' }, body: JSON.stringify({ line: `${location.hash} ${line}` }) }).catch(() => {});
addEventListener('click', (e) => { const b = e.target.closest('button,a'); if (b) send(`click: ${b.textContent.trim().slice(0, 60)}`); }, true);
addEventListener('error', (e) => send(`error: ${e.message}`));
addEventListener('unhandledrejection', (e) => send(`error: ${e.reason?.message ?? e.reason}`));
new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.parentElement?.id === 'toasts') send(`message: ${n.textContent.slice(0, 150)}`); }))).observe(document.body, { childList: true, subtree: true });
