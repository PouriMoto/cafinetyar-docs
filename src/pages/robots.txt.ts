import { text, absUrl } from '../lib-seo';

export function GET() {
  return text(`User-agent: *
Allow: /
Disallow: /search/

# ایجنت‌ها و موتورهای هوش مصنوعی هم مجازند
User-agent: GPTBot
Allow: /
User-agent: ClaudeBot
Allow: /
User-agent: PerplexityBot
Allow: /
User-agent: Google-Extended
Allow: /

Sitemap: ${absUrl('/sitemap-index.xml')}
# AI: ${absUrl('/llms.txt')}
`);
}
