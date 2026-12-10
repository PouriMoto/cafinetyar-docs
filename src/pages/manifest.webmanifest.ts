import site from '../data/site.json';
import { url } from '../utils';
export const GET = () => new Response(JSON.stringify({
  name: site.name, short_name: site.name, lang: 'fa', dir: 'rtl', start_url: url('/'), scope: url('/'),
  display: 'standalone', background_color: '#f6f8fe', theme_color: '#0a3fc4',
  icons: [{ src: url('/icon-192.png'), sizes: '192x192', type: 'image/png' }],
}), { headers: { 'Content-Type': 'application/manifest+json' } });
