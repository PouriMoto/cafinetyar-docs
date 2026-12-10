import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// هر خدمت: src/content/guides/<دسته>/<کد>/index.md  (تصاویر کنار همان فایل)
const guides = defineCollection({
  loader: glob({
    pattern: '**/index.md',
    base: './src/content/guides',
    generateId: ({ entry }) => entry.replace(/\/index\.md$/, '').toLowerCase(),
  }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      description: z.string().optional(),
      category: z.string(),
      code: z.string(),
      priority: z.string().optional(),
      portal: z.string().optional(),
      season: z.string().default('Always'),
      difficulty: z.string().optional(),
      status: z.string().default('Ready'),
      cover: image().optional(),
      coverAlt: z.string().optional(),
      updated: z.string().optional(),
      related: z.array(z.string()).default([]),
      draft: z.boolean().default(false),
    }),
});

export const collections = { guides };
