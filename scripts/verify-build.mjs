#!/usr/bin/env node
/** Verify the main site, blog archive, preserved public URLs, and asset bytes. */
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
function plainText(html) {
  return decodeEntities(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}
function navigationLinks(html, label) {
  for (const match of html.matchAll(/(<nav\b(?:[^'">]|"[^"]*"|'[^']*')*>)([^]*?)<\/nav\s*>/gi)) {
    if (attributes(match[1])['aria-label'] !== label) continue;
    return [...match[2].matchAll(/(<a\b(?:[^'">]|"[^"]*"|'[^']*')*>)([^]*?)<\/a\s*>/gi)]
      .map((anchor) => ({ ...attributes(anchor[1]), text: plainText(anchor[2]) }));
  }
  return [];
}
function postLinks(html) {
  return tags(html)
    .filter(({ name, attrs }) => name === 'a' && attrs.class?.split(/\s+/).includes('post-link'))
    .map(({ attrs }) => new URL(attrs.href, site).pathname);
}
const mainNavigation = new Map([
  ['Home', '/'], ['About', '/about/'], ['Work', '/work/'],
  ['Blog', '/blog/'], ['Contact', '/contact/'],
]);
const publicContacts = ['https://www.linkedin.com/in/marksm/', 'https://github.com/markjulmar'];
function checkNavigation(html, label) {
  const links = navigationLinks(html, 'Main navigation');
  for (const [text, href] of mainNavigation) {
    const matches = links.filter((link) => link.text === text);
    check(matches.length === 1, `${label}: main navigation must contain exactly one ${text} link.`);
    check(matches[0]?.href === href, `${label}: ${text} navigation must point to ${href}.`);
  }
}
function checkBranding(html, label) {
  const pageTags = tags(html);
  const logo = pageTags.find(({ name, attrs }) => name === 'img' && attrs.src === '/brand/julmar-wordmark.svg');
  check(Boolean(logo?.attrs.alt?.trim()), `${label}: the header must show the Julmar wordmark with accessible alternative text.`);
  check(Number(logo?.attrs.width) > 0 && Number(logo?.attrs.height) > 0, `${label}: header logo dimensions must be declared.`);
  check(plainText(html).includes('Software Architecture & Applied AI'), `${label}: the Julmar tagline is missing.`);
  check(pageTags.some(({ name, attrs }) => name === 'link' && attrs.rel === 'icon' && attrs.href === '/brand/julmar-mark.svg'), `${label}: Julmar SVG favicon is missing.`);
  check(pageTags.some(({ name, attrs }) => name === 'link' && attrs.rel === 'apple-touch-icon' && attrs.href === '/brand/julmar-mark-180.png'), `${label}: Julmar touch icon is missing.`);
}
function checkContactLinks(html, label) {
  const links = tags(html).filter(({ name }) => name === 'a').map(({ attrs }) => attrs.href);
  for (const contact of publicContacts) check(links.includes(contact), `${label}: public contact link is missing or changed: ${contact}`);
}
async function readRequired(urlPath, label, exactFile = false) {
  const filename = exactFile ? outputPath(urlPath) : await resolveOutput(urlPath);
  if (!filename || !builtOutputPaths.has(filename)) {
    const exactMessage = urlPath.endsWith('.html') ? ' (must be an actual .html file, not a directory)' : ' (exact file path required)';
    errors.push(`${label}: no generated file for ${urlPath}${exactFile ? exactMessage : ''}`);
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
  check(publishedUrls.has(post.url), `Imported article is absent from the published content collection: ${post.url}`);
  for (const alias of post.legacyUrls) registerLegacyRedirect(alias, post.url);
}
for (const { data } of published) {
  const html = await readRequired(data.url, `Published article ${data.title}`, true);
  if (html) {
    check(canonicalFrom(html) === absolute(data.url), `${data.url}: canonical must be ${absolute(data.url)}`);
    checkNavigation(html, data.url);
    checkBranding(html, data.url);
    const breadcrumb = navigationLinks(html, 'Breadcrumb');
    check(breadcrumb.some((link) => link.text === 'Blog' && link.href === '/blog/'), `${data.url}: article breadcrumb must link back to /blog/.`);
    check(navigationLinks(html, 'Main navigation').some((link) => link.text === 'Blog' && link['aria-current'] === 'page'), `${data.url}: Blog must be the active navigation section.`);
  }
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

let retainedZipCopies = 0;
for (const asset of manifest.assets) {
  const relative = asset.path.replace(/^\//, '');
  const isZip = /\.zip$/i.test(relative);
  // Published assets now live only in public/. Keep checking the immutable
  // migration hashes after removing the old Jekyll inputs. Every ZIP copy is
  // intentionally retained, including the two unpublished legacy locations.
  for (const [label, filename] of [
    ['public', path.join(root, 'public', relative)], ['built', path.join(dist, relative)],
    ...(isZip ? [
      ['legacy sample', path.join(root, relative)],
      ['legacy build sample', path.join(root, '_site', relative)],
    ] : []),
  ]) {
    if (label === 'built' && !builtOutputPaths.has(filename)) { errors.push(`Built asset missing or has incorrect filename case: ${asset.path}`); continue; }
    if (!await isFile(filename)) { errors.push(`${label} asset missing: ${asset.path}`); continue; }
    const bytes = await readFile(filename);
    check(bytes.length === asset.bytes && sha256(bytes) === asset.sha256, `${label} asset bytes changed: ${asset.path}`);
    if (isZip && label !== 'built') retainedZipCopies++;
  }
}

const home = await readRequired('/', 'Homepage');
const about = await readRequired('/about/', 'About page');
const work = await readRequired('/work/', 'Selected work page');
const blog = await readRequired('/blog/', 'Blog archive');
const contact = await readRequired('/contact/', 'Contact page');
const thanks = await readRequired('/contact/thanks/', 'Contact thank-you page');
const notFound = await readRequired('/404.html', 'GitHub Pages 404 page', true);
if (home) {
  check(canonicalFrom(home) === absolute('/'), 'Homepage canonical must use https://julmar.com/.');
  const links = postLinks(home);
  check(links.length <= published.length, `Homepage has more featured links than published articles (${links.length}/${published.length}).`);
  check(published.length === 0 || links.length > 0, 'Homepage must feature at least one published article.');
  check(new Set(links).size === links.length, 'Homepage contains duplicate post links.');
  for (const url of links) check(publishedUrls.has(url), `Homepage links to an unknown or unpublished article: ${url}`);
  check(tags(home).some(({ name, attrs }) => name === 'a' && attrs.href === '/contact/' && attrs.class?.split(/\s+/).includes('button')), 'Homepage must have a contact button pointing to /contact/.');
  checkContactLinks(home, 'Homepage');
  const headings = [...home.matchAll(/<h[1-6]\b[^>]*>([^]*?)<\/h[1-6]\s*>/gi)].map((match) => plainText(match[1]));
  for (const name of ['ConvertLearnToDoc', 'Docs Orchestration Agent', 'TAPI Libraries', 'DXPlus']) {
    check(headings.includes(name), `Homepage is missing selected project ${name}.`);
  }
  // The user explicitly excluded a current developer-training service. Scope
  // this check to service/CTA sections, not historical About or archived posts.
  const serviceClasses = ['expertise-section', 'ai-section', 'contact-section'];
  const serviceSections = [...home.matchAll(/(<section\b(?:[^'">]|"[^"]*"|'[^']*')*>)([^]*?)<\/section\s*>/gi)]
    .filter((match) => attributes(match[1]).class?.split(/\s+/).some((name) => serviceClasses.includes(name)));
  for (const name of serviceClasses) check(serviceSections.some((match) => attributes(match[1]).class?.split(/\s+/).includes(name)), `Homepage is missing its ${name} section.`);
  const serviceCopy = plainText(serviceSections.map((match) => match[2]).join(' '));
  check(!/\b(?:developer\s+training|training\s+(?:services?|courses?|workshops?)|(?:courses?|workshops?)\s+for\s+developers)\b/i.test(serviceCopy), 'Current service copy must not offer developer training.');
}
if (blog) {
  check(canonicalFrom(blog) === absolute('/blog/'), 'Blog archive canonical must use https://julmar.com/blog/.');
  const links = postLinks(blog);
  check(links.length === published.length, `Blog archive has ${links.length} post links for ${published.length} published articles.`);
  check(new Set(links).size === links.length, 'Blog archive contains duplicate post links.');
  for (const url of publishedUrls) check(links.includes(url), `Blog archive is missing published article ${url}`);
  const ids = new Set(tags(blog).map(({ attrs }) => attrs.id).filter(Boolean));
  for (const link of navigationLinks(blog, 'Archive years')) check(link.href?.startsWith('#') && ids.has(link.href.slice(1)), `Blog archive has a broken year-navigation target: ${link.href}`);
}
if (about) check(canonicalFrom(about) === absolute('/about/'), 'About page canonical must use https://julmar.com/about/.');
if (work) {
  check(canonicalFrom(work) === absolute('/work/'), 'Selected work canonical must use https://julmar.com/work/.');
  const links = tags(work).filter(({ name }) => name === 'a').map(({ attrs }) => attrs.href);
  for (const repository of ['ConvertLearnToDoc', 'docs-orchestration-agent', 'atapi.net', 'itapi3', 'tsplib2', 'tsplib3', 'DXPlus']) {
    const url = `https://github.com/markjulmar/${repository}`;
    check(links.includes(url), `Selected work is missing repository link ${url}`);
  }
  checkContactLinks(work, 'Selected work');
}
if (contact) {
  check(canonicalFrom(contact) === absolute('/contact/'), 'Contact page canonical must use https://julmar.com/contact/.');
  const contactTags = tags(contact);
  const robots = contactTags.filter(({ name, attrs }) => name === 'meta' && attrs.name?.toLowerCase() === 'robots');
  check(!robots.some(({ attrs }) => attrs.content?.toLowerCase().split(/[\s,]+/).includes('noindex')), 'Contact page must remain indexable.');
  checkContactLinks(contact, 'Contact page');
  const forms = [...contact.matchAll(/(<form\b(?:[^'">]|"[^"]*"|'[^']*')*>)([^]*?)<\/form\s*>/gi)];
  check(forms.length === 1, 'Contact page must contain exactly one enquiry form.');
  if (forms.length === 1) {
    const form = forms[0];
    const formAttrs = attributes(form[1]);
    check(formAttrs.method?.toUpperCase() === 'POST', 'Contact form must use POST.');
    check(formAttrs.action === 'https://formsubmit.co/support@julmar.com', 'Contact form must submit to the FormSubmit endpoint for support@julmar.com.');
    const formTags = tags(form[2]);
    const fields = formTags.filter(({ name }) => ['input', 'select', 'textarea'].includes(name));
    const labels = [...form[2].matchAll(/(<label\b(?:[^'">]|"[^"]*"|'[^']*')*>)([^]*?)<\/label\s*>/gi)]
      .map((label) => ({ ...attributes(label[1]), text: plainText(label[2]) }));
    const expectedFields = new Map([
      ['name', 'input'], ['email', 'input'], ['interest', 'select'], ['message', 'textarea'], ['company', 'input'],
    ]);
    const fieldIds = fields.map(({ attrs }) => attrs.id).filter(Boolean);
    check(new Set(fieldIds).size === fieldIds.length, 'Contact form fields must have unique IDs.');
    for (const [fieldName, element] of expectedFields) {
      const matches = fields.filter(({ attrs }) => attrs.name === fieldName);
      check(matches.length === 1, `Contact form must contain exactly one named ${fieldName} field.`);
      const field = matches[0];
      if (!field) continue;
      check(field.name === element, `Contact form ${fieldName} must use a ${element} element.`);
      check(!Object.hasOwn(field.attrs, 'disabled'), `Contact form ${fieldName} field must be enabled.`);
      check(Object.hasOwn(field.attrs, 'required') === (fieldName !== 'company'), `Contact form ${fieldName} must be ${fieldName === 'company' ? 'optional' : 'required'}.`);
      check(Boolean(field.attrs.id) && labels.some((label) => label.for === field.attrs.id && label.text), `Contact form ${fieldName} must have an associated visible label.`);
      if (fieldName === 'email') check(field.attrs.type === 'email', 'Contact form email must use type="email".');
    }
    const nextFields = fields.filter(({ attrs }) => attrs.name === '_next');
    check(nextFields.length === 1 && nextFields[0].attrs.type === 'hidden' && nextFields[0].attrs.value === absolute('/contact/thanks/'), 'Contact form must return to https://julmar.com/contact/thanks/ through one hidden _next field.');
    const honeyFields = fields.filter(({ attrs }) => attrs.name === '_honey');
    check(honeyFields.length === 1 && !Object.hasOwn(honeyFields[0].attrs, 'required'), 'Contact form must include one optional _honey spam trap.');
    check(!fields.some(({ attrs }) => attrs.name === '_captcha' && attrs.value?.trim().toLowerCase() === 'false'), 'Contact form must not disable FormSubmit CAPTCHA protection.');
    check(formTags.some(({ name, attrs }) => ['button', 'input'].includes(name) && attrs.type?.toLowerCase() === 'submit' && !Object.hasOwn(attrs, 'disabled')), 'Contact form must include an enabled submit button.');
  }
}
if (thanks) {
  check(canonicalFrom(thanks) === absolute('/contact/thanks/'), 'Contact thank-you canonical must use https://julmar.com/contact/thanks/.');
  check(tags(thanks).some(({ name, attrs }) => name === 'meta' && attrs.name?.toLowerCase() === 'robots' && attrs.content?.toLowerCase().split(/[\s,]+/).includes('noindex')), 'Contact thank-you page must declare robots noindex.');
}
if (notFound) check(new URL(canonicalFrom(notFound) ?? '', site).origin === site.origin, '404 page canonical must use https://julmar.com.');
for (const [label, html] of [['Homepage', home], ['About', about], ['Selected work', work], ['Blog archive', blog], ['Contact page', contact], ['Contact thank-you page', thanks], ['404 page', notFound]]) {
  if (!html) continue;
  checkNavigation(html, label);
  checkBranding(html, label);
}

for (const url of ['/brand/julmar-wordmark.svg', '/brand/julmar-mark.svg', '/brand/julmar-mark-180.png']) {
  const filename = outputPath(url);
  if (!builtOutputPaths.has(filename)) { errors.push(`Brand asset missing or has incorrect filename case: ${url}`); continue; }
  const bytes = await readFile(filename);
  const original = await readFile(path.join(root, 'public', url.replace(/^\//, '')));
  check(sha256(bytes) === sha256(original), `Brand asset changed during build: ${url}`);
  if (url.endsWith('.svg')) check(/<svg\b/i.test(bytes.toString('utf8')), `Brand asset is not an SVG: ${url}`);
  else check(bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && bytes.readUInt32BE(16) === 180 && bytes.readUInt32BE(20) === 180, 'Julmar touch icon must be a 180×180 PNG.');
}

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
  for (const url of ['/', '/about/', '/work/', '/blog/', '/contact/', ...publishedUrls]) check(locationSet.has(absolute(url)), `Sitemap is missing ${absolute(url)}`);
  check(!locationSet.has(absolute('/contact/thanks/')), 'Sitemap must exclude the noindex contact thank-you page.');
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
    for (const [label, text] of [['homepage', home], ['blog archive', blog], ['feed', feed], ['sitemap', sitemap]]) {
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
console.log(`Verified ${manifest.assets.length} byte-identical public/built assets, ${retainedZipCopies} retained repository ZIP copies, and ${localReferences} local references across ${htmlFiles.length} HTML files.`);
console.log(`Verified main-site branding/navigation, contact form and noindex thank-you page, homepage featured articles, full Blog archive, Work, About, 404, Atom feed, sitemap, canonical domain, CNAME, and ${drafts.length} excluded draft${drafts.length === 1 ? '' : 's'}.`);
