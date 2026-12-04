import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import { readdirSync, readFileSync } from 'node:fs';
import matter from 'gray-matter';

const contentRoot = new URL('./src/content/blog/', import.meta.url);
const posts = readdirSync(contentRoot, { recursive: true })
  .filter((file) => /\.(md|mdx)$/.test(file))
  .map((file) => matter(readFileSync(new URL(file, contentRoot), 'utf8')).data)
  .filter((data) => !data.draft);
const canonicalUrls = new Set();
const redirects = {};
for (const post of posts) {
  if (canonicalUrls.has(post.url)) throw new Error(`Duplicate post URL: ${post.url}`);
  canonicalUrls.add(post.url);
}
for (const post of posts) {
  for (const alias of post.legacyUrls ?? []) {
    if (!/^\/[^?#]+\.html$/.test(alias)) throw new Error(`Post alias must end in .html: ${alias}`);
    const key = alias.replace(/\.html$/, '');
    if (canonicalUrls.has(alias) || key in redirects) throw new Error(`Conflicting post alias: ${alias}`);
    redirects[key] = post.url;
  }
}
export default defineConfig({
  site: 'https://julmar.com', output: 'static', integrations: [mdx(), react()],
  // Preserve /about/index.html while emitting the archive as exact *.html files.
  build: { format: 'preserve' },
  redirects,
  markdown: { shikiConfig: {
    theme: 'github-light',
    langs: [{ name: 'output', scopeName: 'text.output', aliases: ['console'], patterns: [] }],
  } },
});
