import type { APIRoute } from 'astro';
import { getPosts, site } from '../lib/blog';
export const GET: APIRoute = async () => {
  const urls = ['/', '/about/', '/work/', '/blog/', '/contact/', ...(await getPosts()).map((post) => post.data.url)];
  const content = urls.map((url) => `<url><loc>${new URL(url, site.url).href.replace(/&/g, '&amp;')}</loc></url>`).join('');
  return new Response(`<?xml version="1.0" encoding="utf-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${content}</urlset>`, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
