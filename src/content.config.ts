import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';
const blog = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    url: z.string().regex(/^\/[^?#]+\.html$/, 'Use an absolute post URL ending in .html'),
    description: z.string().optional(),
    categories: z.union([z.string(), z.array(z.string())]).optional(),
    tags: z.union([z.string(), z.array(z.string())]).optional(),
    legacyUrls: z.array(z.string()).default([]), draft: z.boolean().default(false),
  }),
});
export const collections = { blog };
