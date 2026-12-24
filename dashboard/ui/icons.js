// آیکون‌های خطی به سبک Lucide (محلی، بدون اینترنت)
const P = {"edit": "M4 20h4L19 9l-4-4L4 16zM13 7l4 4", "home": "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z", "items": "M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8", "tools": "M14.7 6.3a4 4 0 0 0-5.4 5L3 17.6 6.4 21l6.3-6.3a4 4 0 0 0 5-5.4l-2.5 2.5-3-3z", "commands": "M6 4l14 8-14 8z", "shots": "M3 8h4l2-3h6l2 3h4v12H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7", "send": "M22 2 11 13M22 2l-7 20-4-9-9-4z", "log": "M12 7v5l3 3M3 12a9 9 0 1 0 3-7L3 8M3 3v5h5", "settings": "M4 6h10M18 6h2M4 12h2M10 12h10M4 18h12M20 18h0M16 4v4M8 10v4M18 16v4", "help": "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 17h0", "more": "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z", "overview": "M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6", "fields": "M12 20h9M16 3l5 5L8 21H3v-5z", "text": "M4 6h16M4 12h16M4 18h10", "faq": "M4 4h16v13H9l-5 4zM10 8a2 2 0 1 1 3 2l-1 1M12 14h0", "steps": "M9 6h12M9 12h12M9 18h12M4 6h0M4 12h0M4 18h0", "video": "M3 6h13v12H3zM16 10l5-3v10l-5-3", "cover": "M3 4h18v16H3zM8 9h0M21 16l-5-5L5 20", "attach": "M20 11l-8 8a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8", "history": "M12 7v5l3 3M3 12a9 9 0 1 0 3-7L3 8M3 3v5h5", "review": "M4 12l5 5L20 6"};
export function icon(name) {
  const s = document.createElement('span'); s.className = 'ic'; s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${P[name] ?? P.more}"/></svg>`;
  return s;
}

// ایموجی ابتدای متن‌ها را به آیکون خطی تبدیل می‌کند
const E = { '💾': 'M5 3h12l4 4v14H3V3zM7 3v6h9V3M7 21v-7h10v7', '🖼': P.cover, '🎥': P.video, '📸': P.shots, '📥': 'M12 3v12M7 10l5 5 5-5M4 21h16', '⬆': 'M12 21V9M7 14l5-5 5 5M4 3h16', '🔗': 'M10 14a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l1-1', '➕': 'M12 5v14M5 12h14', '☰': P.steps, '⏹': 'M6 6h12v12H6z', '🪟': 'M3 5h18v14H3zM3 9h18', '🫥': P.overview };
export function withIcons(text) {
  const m = /^(\p{Extended_Pictographic})\uFE0F?\s*/u.exec(text);
  if (!m || !E[m[1]]) return [text];
  const s = document.createElement('span'); s.className = 'ic';
  s.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${E[m[1]]}"/></svg>`;
  return [s, text.slice(m[0].length)];
}
