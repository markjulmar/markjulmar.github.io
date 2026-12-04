#!/usr/bin/env node
/** Verify the built site preserves public URLs, article links, and asset bytes. */
import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const manifest = JSON.parse(await readFile(path.join(root, 'src/data/migration-manifest.json'), 'utf8'));
const site = new URL(manifest.canonicalSite);
const errors = [];
const check = (condition, message) => { if (!condition) errors.push(message); };
check(site.origin === 'https://julmar.com', 'The migration must retain https://julmar.com as its canonical domain.');
const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');
const absolute = (url) => new URL(url, site).href;
const entities = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: '\u00a0' };
function decodeEntities(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (whole, entity) => {
    if (entity[0] !== '#') return entities[entity.toLowerCase()] ?? whole;
    const code = entity[1].toLowerCase() === 'x' ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10);
    return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}
function attributes(tag) {
  const result = {};
  const body = tag.replace(/^<\/?[\w:-]+/, '').replace(/\/?\s*>$/, '');
  const expression = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  for (const match of body.matchAll(expression)) {
    result[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return result;
}
function tags(html) {
  // Script/style contents can contain HTML-looking example strings; only the
  // actual tags and attributes participate in browser URL resolution.
  const clean = html.replace(/<!--[^]*?-->/g, '').replace(/(<(script|style)\b[^>]*>)[^]*?(<\/\2\s*>)/gi, '$1$3');
  return [...clean.matchAll(/<[a-zA-Z][\w:-]*(?:\s+(?:[^'">]|"[^"]*"|'[^']*')*)?\s*\/?>/g)]
    .map(([raw]) => ({ name: raw.match(/^<([\w:-]+)/)[1].toLowerCase(), attrs: attributes(raw) }));
}
async function isFile(filename) {
  try { return (await stat(filename)).isFile(); } catch { return false; }
}
async function filesIn(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await filesIn(filename));
    else if (entry.isFile()) files.push(filename);
  }
  return files;
}
function outputPath(urlPath) {
  const decoded = decodeURIComponent(urlPath);
  const filename = path.resolve(dist, `.${decoded}`);
  if (filename !== dist && !filename.startsWith(`${dist}${path.sep}`)) throw new Error(`URL escapes build directory: ${urlPath}`);
  return filename;
}
async function resolveOutput(urlPath) {
  const filename = outputPath(urlPath);
  if (builtOutputPaths.has(filename)) return filename;
  const index = path.join(filename, 'index.html');
  if (builtOutputPaths.has(index)) return index;
  if (!path.extname(urlPath) && builtOutputPaths.has(`${filename}.html`)) return `${filename}.html`;
  return undefined;
}
function htmlUrl(filename) {
  const relative = path.relative(dist, filename).split(path.sep).join('/');
  return `/${relative}`.replace(/index\.html$/, '');
}
function canonicalFrom(html) {
  return tags(html).find(({ name, attrs }) => name === 'link' && attrs.rel?.toLowerCase().split(/\s+/).includes('canonical'))?.attrs.href;
}
async function readRequired(urlPath, label, exactFile = false) {
  const filename = exactFile ? outputPath(urlPath) : await resolveOutput(urlPath);
  if (!filename || !builtOutputPaths.has(filename)) {
    errors.push(`${label}: no generated file for ${urlPath}${exactFile ? ' (must be an actual .html file, not a directory)' : ''}`);
    return undefined;
  }
  return readFile(filename, 'utf8');
}

if (!await isFile(path.join(dist, 'index.html'))) {
  console.error('Build verification failed: dist/index.html is missing. Run npm run build first.');
  process.exit(1);
}
// Resolve against the exact directory entry names so local verification also
// catches filename case errors on case-insensitive development filesystems.
const builtFiles = await filesIn(dist);
const builtOutputPaths = new Set(builtFiles);

const contentFiles = (await filesIn(path.join(root, 'src/content/blog'))).filter((filename) => /\.(md|mdx)$/i.test(filename));
const entries = contentFiles.map((filename) => ({ filename, ...matter.read(filename) }));
const published = entries.filter(({ data }) => !data.draft);
const drafts = entries.filter(({ data }) => data.draft);
const publishedUrls = new Set(published.map(({ data }) => data.url));
check(publishedUrls.size === published.length, 'Published posts contain duplicate URLs.');
const legacyRedirects = new Map();
function registerLegacyRedirect(alias, canonical) {
  check(!legacyRedirects.has(alias) || legacyRedirects.get(alias) === canonical, `${alias}: conflicting legacy redirect targets.`);
  legacyRedirects.set(alias, canonical);
}

for (const post of manifest.posts) {
  const html = await readRequired(post.url, post.source, true);
  if (html) check(canonicalFrom(html) === absolute(post.url), `${post.url}: canonical must be ${absolute(post.url)}`);
  check(publishedUrls.has(post.url), `Imported article is absent from the published content collection: ${post.url}`);
  for (const alias of post.legacyUrls) registerLegacyRedirect(alias, post.url);
}
for (const { data } of published) {
  for (const alias of data.legacyUrls ?? []) registerLegacyRedirect(alias, data.url);
}
for (const [alias, canonical] of legacyRedirects) {
  const redirect = await readRequired(alias, `Legacy alias for ${canonical}`, true);
  if (!redirect) continue;
  const refresh = tags(redirect).find(({ name, attrs }) => name === 'meta' && attrs['http-equiv']?.toLowerCase() === 'refresh');
  const target = refresh?.attrs.content?.match(/(?:^|;)\s*url\s*=\s*["']?([^"']+)/i)?.[1]?.trim();
  check(target && absolute(target) === absolute(canonical), `${alias}: refresh redirect must point to ${canonical}`);
  check(canonicalFrom(redirect) === absolute(canonical), `${alias}: canonical must point to ${canonical}`);
}

for (const asset of manifest.assets) {
  const relative = asset.path.replace(/^\//, '');
  for (const [label, filename] of [
    ['original', path.join(root, relative)], ['public', path.join(root, 'public', relative)], ['built', path.join(dist, relative)],
  ]) {
    if (label === 'built' && !builtOutputPaths.has(filename)) { errors.push(`Built asset missing or has incorrect filename case: ${asset.path}`); continue; }
    if (!await isFile(filename)) { errors.push(`${label} asset missing: ${asset.path}`); continue; }
    const bytes = await readFile(filename);
    check(bytes.length === asset.bytes && sha256(bytes) === asset.sha256, `${label} asset bytes changed: ${asset.path}`);
  }
}

const home = await readRequired('/', 'Homepage');
const about = await readRequired('/about/', 'About page');
const notFound = await readRequired('/404.html', 'GitHub Pages 404 page', true);
if (home) {
  check(canonicalFrom(home) === absolute('/'), 'Homepage canonical must use https://julmar.com/.');
  const links = tags(home).filter(({ name, attrs }) => name === 'a' && attrs.class?.split(/\s+/).includes('post-link')).map(({ attrs }) => new URL(attrs.href, site).pathname);
  check(links.length === published.length, `Homepage has ${links.length} post links for ${published.length} published articles.`);
  check(new Set(links).size === links.length, 'Homepage contains duplicate post links.');
  for (const url of publishedUrls) check(links.includes(url), `Homepage is missing published article ${url}`);
}
if (about) check(canonicalFrom(about) === absolute('/about/'), 'About page canonical must use https://julmar.com/about/.');
if (notFound) check(new URL(canonicalFrom(notFound) ?? '', site).origin === site.origin, '404 page canonical must use https://julmar.com.');

const feed = await readRequired('/feed.xml', 'Atom feed', true);
if (feed) {
  check(/<feed\b[^>]*xmlns=["']http:\/\/www\.w3\.org\/2005\/Atom["']/.test(feed), 'feed.xml must remain an Atom feed.');
  const feedTags = tags(feed);
  const self = feedTags.find(({ name, attrs }) => name === 'link' && attrs.rel === 'self');
  check(self?.attrs.href === absolute('/feed.xml'), 'Atom self link must be https://julmar.com/feed.xml.');
  const feedAlternate = feedTags.find(({ name, attrs }) => name === 'link' && attrs.rel === 'alternate');
  check(feedAlternate?.attrs.href === absolute('/'), 'Atom site link must be https://julmar.com/.');
  const nonIdentityFeed = feed.replace(/<id>[^]*?<\/id>/g, '');
  check(!/https?:\/\/markjulmar\.github\.io/i.test(nonIdentityFeed), 'Old GitHub feed URLs may remain only in stable identity elements.');
  const feedEntries = [...feed.matchAll(/<entry\b[^>]*>([^]*?)<\/entry>/g)].map((match) => match[1]);
  check(published.length === 0 || feedEntries.length > 0, 'Atom feed has no entries for published articles.');
  const seen = new Set();
  for (const entry of feedEntries) {
    const alternate = tags(entry).find(({ name, attrs }) => name === 'link' && attrs.rel === 'alternate')?.attrs.href;
    const parsed = alternate ? new URL(alternate, site) : undefined;
    check(parsed?.origin === site.origin && publishedUrls.has(parsed.pathname), `Atom entry has an unknown/noncanonical alternate link: ${alternate ?? '(missing)'}`);
    check(!seen.has(alternate), `Atom feed has duplicate entry link: ${alternate}`);
    seen.add(alternate);
    check(/<content\b[^>]*type=["']html["'][^>]*>[^]+?<\/content>/.test(entry), `Atom entry has lost its full article content: ${alternate ?? '(missing link)'}`);
    if (parsed && manifest.posts.some((post) => post.url === parsed.pathname)) {
      const id = entry.match(/<id>([^]*?)<\/id>/)?.[1];
      const historicalId = `https://markjulmar.github.io${parsed.pathname.replace(/\.html$/, '')}`;
      check(decodeEntities(id ?? '') === historicalId, `Atom entry identity changed for imported article: ${parsed.pathname}`);
    }
  }
}

const sitemap = await readRequired('/sitemap.xml', 'Sitemap', true);
if (sitemap) {
  const locations = [...sitemap.matchAll(/<loc>([^]*?)<\/loc>/g)].map((match) => decodeEntities(match[1]));
  const locationSet = new Set(locations);
  for (const url of ['/', '/about/', ...publishedUrls]) check(locationSet.has(absolute(url)), `Sitemap is missing ${absolute(url)}`);
  check(locationSet.size === locations.length, 'Sitemap contains duplicate locations.');
  for (const location of locations) {
    const parsed = new URL(location, site);
    check(parsed.origin === site.origin, `Sitemap location has wrong domain: ${location}`);
    check(Boolean(await resolveOutput(parsed.pathname)), `Sitemap location has no generated output: ${location}`);
  }
}

const htmlFiles = builtFiles.filter((filename) => filename.endsWith('.html'));
let localReferences = 0;
const checkedReferences = new Set();
for (const filename of htmlFiles) {
  const html = await readFile(filename, 'utf8');
  const baseUrl = new URL(htmlUrl(filename), site);
  const pageTags = tags(html);
  const canonical = canonicalFrom(html);
  check(Boolean(canonical) && new URL(canonical, site).origin === site.origin, `${path.relative(dist, filename)}: missing or incorrect canonical domain.`);
  for (const { attrs } of pageTags) {
    for (const attribute of ['href', 'src', 'poster']) {
      const reference = attrs[attribute];
      if (!reference || reference.startsWith('#') || /^(?:data|mailto|tel|javascript|blob):/i.test(reference)) continue;
      let url;
      try { url = new URL(reference, baseUrl); }
      catch { errors.push(`${path.relative(dist, filename)}: invalid ${attribute}=${reference}`); continue; }
      if (url.origin !== site.origin) continue;
      const key = `${url.pathname}`;
      localReferences++;
      if (checkedReferences.has(key)) continue;
      checkedReferences.add(key);
      check(Boolean(await resolveOutput(url.pathname)), `${path.relative(dist, filename)}: unresolved local ${attribute}=${reference}`);
    }
    if ((attrs.rel === 'canonical' || attrs.property === 'og:url') && /localhost|127\.0\.0\.1|markjulmar\.github\.io/i.test(attrs.href ?? attrs.content ?? '')) {
      errors.push(`${path.relative(dist, filename)}: stale canonical/og:url metadata.`);
    }
  }
}

for (const { filename, data } of drafts) {
  if (typeof data.url !== 'string') { errors.push(`Draft has no URL to verify exclusion: ${path.relative(root, filename)}`); continue; }
  for (const url of [data.url, ...(data.legacyUrls ?? [])]) {
    check(!await resolveOutput(url), `Draft was emitted into production: ${url}`);
    for (const [label, text] of [['homepage', home], ['feed', feed], ['sitemap', sitemap]]) {
      check(!text?.includes(url), `Draft ${url} is referenced in the production ${label}.`);
    }
  }
}

const cname = await readRequired('/CNAME', 'Custom-domain marker', true);
if (cname) check(cname.trim() === site.hostname, 'Built CNAME must remain julmar.com.');

if (errors.length) {
  console.error(`Build verification failed (${errors.length} issue${errors.length === 1 ? '' : 's'}):`);
  for (const error of errors.slice(0, 25)) console.error(`- ${error}`);
  if (errors.length > 25) console.error(`- …and ${errors.length - 25} more issues.`);
  process.exit(1);
}
console.log(`Verified ${manifest.posts.length} original article URLs, ${published.length} published posts, and ${legacyRedirects.size} legacy redirects.`);
console.log(`Verified ${manifest.assets.length} byte-identical original/public/built assets and ${localReferences} local references across ${htmlFiles.length} HTML files.`);
console.log(`Verified About, 404, Atom feed, sitemap, canonical domain, CNAME, and ${drafts.length} excluded draft${drafts.length === 1 ? '' : 's'}.`);
