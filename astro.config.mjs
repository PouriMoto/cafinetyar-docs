import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import fs from 'node:fs';
import remarkDirective from 'remark-directive';
import remarkBreaks from 'remark-breaks';
import remarkCallouts from './src/plugins/remark-callouts.mjs';
import remarkGuideLinks from './src/plugins/remark-guide-links.mjs';
import rehypeGuideSteps from './src/plugins/rehype-guide-steps.mjs';
import site from './src/data/site.json' with { type: 'json' };

const { githubUser, repo, customDomain } = site.domain;
const custom = (process.env.CUSTOM_DOMAIN ?? customDomain ?? '').trim();

// دامنه سفارشی => ریشه "/" ؛ در غیر این صورت آدرس github.io
const siteUrl = custom ? `https://${custom}` : `https://${githubUser}.github.io`;
const base = custom ? '/' : `/${repo}`;

// فایل CNAME برای GitHub Pages
fs.mkdirSync('./public', { recursive: true });
if (custom) fs.writeFileSync('./public/CNAME', custom + '\n');
else if (fs.existsSync('./public/CNAME')) fs.unlinkSync('./public/CNAME');

export default defineConfig({
  site: siteUrl,
  base,
  trailingSlash: 'always',
  integrations: [sitemap({ filter: (page) => !page.includes('/search/') })],
  markdown: { remarkPlugins: [remarkBreaks, remarkDirective, remarkCallouts, [remarkGuideLinks, { base, features: site.features ?? {} }]], rehypePlugins: [rehypeGuideSteps] },
});
