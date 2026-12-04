import type { APIRoute } from 'astro';
import { render } from 'astro:content';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import mdxRenderer from '@astrojs/mdx/server.js';
import reactRenderer from '@astrojs/react/server.js';
import migration from '../data/migration-manifest.json';
import { getPosts, site, postDescription } from '../lib/blog';

const xml = (text: string) => text.replace(/[<>&"']/g, (character) => ({
  '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
}[character]!));
const importedUrls = new Set(migration.posts.map((post) => post.url));
// Atom IDs are permanent identifiers, even when the preferred domain changes.
const originalFeedOrigin = 'https://markjulmar.github.io';
const values = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value : (value ?? '').split(/\s+/).filter(Boolean);

function absoluteAttribute(value: string, articleUrl: string) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
  const decoded = value.replace(/&(?:amp|quot|apos|lt|gt);/g, (entity) => ({
    '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>',
  }[entity]!));
  return xml(new URL(decoded, articleUrl).href);
}

function feedHtml(html: string, articleUrl: string) {
  return html
    // Readers display the server-rendered content; browser hydration is not
    // part of the feed. Keep component output while dropping its wrappers.
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<\/?astro-(?:island|slot)\b[^>]*>/gi, '')
    // Match actual start tags (respecting quoted attribute values), never text
    // such as `href="..."` inside an escaped HTML/XAML code example.
    .replace(/<[a-z][a-z0-9:-]*(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi, (tag) => tag
      .replace(/(\s)(href|src|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi,
        (_, space: string, attribute: string, doubleQuoted: string | undefined, singleQuoted: string | undefined, unquoted: string | undefined) =>
          `${space}${attribute}="${absoluteAttribute(doubleQuoted ?? singleQuoted ?? unquoted ?? '', articleUrl)}"`)
      .replace(/(\s)srcset\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi,
        (_, space: string, doubleQuoted: string | undefined, singleQuoted: string | undefined, unquoted: string | undefined) => {
          const value = doubleQuoted ?? singleQuoted ?? unquoted ?? '';
          const absolute = value.split(/,\s+/).map((candidate) => {
            const [url, ...descriptor] = candidate.trim().split(/\s+/);
            return [absoluteAttribute(url, articleUrl), ...descriptor].join(' ');
          }).join(', ');
          return `${space}srcset="${absolute}"`;
        }));
}

export const GET: APIRoute = async () => {
  const posts = await getPosts();
  const container = await AstroContainer.create({ astroConfig: { site: site.url } });
  // MDX emits Astro JSX nodes. Register its renderer before React so React
  // receives only the React components nested inside the MDX document.
  container.addServerRenderer({ name: '@astrojs/mdx', renderer: mdxRenderer });
  container.addServerRenderer({ name: '@astrojs/react', renderer: reactRenderer });
  container.addClientRenderer({ name: '@astrojs/react', entrypoint: '@astrojs/react/client.js' });

  const entries: string[] = [];
  for (const post of posts.slice(0, 10)) {
    const url = new URL(post.data.url, site.url).href;
    const id = importedUrls.has(post.data.url)
      ? new URL(post.data.url.replace(/\.html$/, ''), originalFeedOrigin).href
      : url;
    const { Content } = await render(post);
    const html = feedHtml(await container.renderToString(Content, {
      request: new Request(url),
    }), url);
    const firstParagraph = html.match(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/i)?.[1];
    const summary = post.data.description ?? firstParagraph ?? postDescription(post);
    const summaryType = !post.data.description && firstParagraph ? 'html' : 'text';
    const categories = [...values(post.data.categories), ...values(post.data.tags)]
      .map((term) => `<category term="${xml(term)}"/>`).join('');
    entries.push(`<entry><title type="html">${xml(post.data.title)}</title><link href="${xml(url)}" rel="alternate" type="text/html" title="${xml(post.data.title)}"/><id>${xml(id)}</id><published>${post.data.date}T00:00:00Z</published><updated>${post.data.date}T00:00:00Z</updated><content type="html" xml:base="${xml(url)}">${xml(html)}</content><author><name>${xml(site.author)}</name></author>${categories}<summary type="${summaryType}">${xml(summary)}</summary></entry>`);
  }
  const updated = new Date().toISOString();
  const feedUrl = new URL('/feed.xml', site.url).href;
  const feedId = new URL('/feed.xml', originalFeedOrigin).href;
  return new Response(`<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title type="html">${xml(site.title)}</title><subtitle>${xml(site.description)}</subtitle><link href="${xml(feedUrl)}" rel="self" type="application/atom+xml"/><link href="${xml(site.url)}/" rel="alternate" type="text/html"/><id>${xml(feedId)}</id><updated>${updated}</updated>${entries.join('')}</feed>`, {
    headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' },
  });
};
