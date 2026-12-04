#!/usr/bin/env node
/**
 * Import the original Jekyll archive without changing article text or asset URLs.
 * Run once when migrating, or rerun to verify the import is reproducible.
 * Existing MDX articles are not touched by this importer.
 */
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = path.join(root, '_posts');
const targetDir = path.join(root, 'src/content/blog');
const manifestPath = path.join(root, 'src/data/migration-manifest.json');
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const toPosix = (value) => value.split(path.sep).join('/');

async function filesUnder(dir) {
  const output = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) output.push(...await filesUnder(file));
    else if (entry.isFile()) output.push(file);
  }
  return output.sort();
}

function list(value) {
  return Array.isArray(value) ? value : String(value ?? '').split(/\s+/).filter(Boolean);
}

const originals = (await readdir(sourceDir)).filter((name) => /\.(?:markdown|md|mdx)$/i.test(name)).sort();
const legacyHtml = (await filesUnder(path.join(root, '_site'))).filter((file) => file.endsWith('.html'));
const legacyPathsBySlug = new Map();
for (const file of legacyHtml) {
  const slug = path.basename(file, '.html');
  const paths = legacyPathsBySlug.get(slug) ?? [];
  paths.push(`/${toPosix(path.relative(path.join(root, '_site'), file))}`);
  legacyPathsBySlug.set(slug, paths);
}

const entries = [];
const bySourceId = new Map();
const bySlug = new Map();
const allUrls = new Map();
for (const filename of originals) {
  const source = await readFile(path.join(sourceDir, filename), 'utf8');
  const parsed = matter(source);
  const sourceId = filename.replace(/\.(?:markdown|md|mdx)$/i, '');
  const match = sourceId.match(/^(\d{4})-(\d{2})-(\d{2})-(.+)$/);
  if (!match) throw new Error(`Post filename does not contain a date and slug: ${filename}`);
  const [, year, month, day, slug] = match;
  const date = `${year}-${month}-${day}`;
  const originalDate = source.match(/^date:\s*(.+)$/m)?.[1]?.trim();
  if (originalDate && originalDate.replace(/^['"]|['"]$/g, '').slice(0, 10) !== date) {
    throw new Error(`Source date disagrees with filename: ${filename}`);
  }
  const categories = list(parsed.data.categories).map((value) => String(value).toLowerCase());
  const url = parsed.data.permalink ?? `/${[...categories, year, month, day, slug].join('/')}.html`;
  const legacyUrls = (legacyPathsBySlug.get(slug) ?? []).filter((value) => value !== url);
  const entry = { filename, sourceId, source, parsed, date, originalDate, url, legacyUrls };
  entries.push(entry);
  bySourceId.set(sourceId, entry);
  if (bySlug.has(slug)) throw new Error(`Duplicate post slug: ${slug}`);
  bySlug.set(slug, entry);
  for (const candidate of [url, ...legacyUrls]) {
    if (allUrls.has(candidate)) throw new Error(`Duplicate post route ${candidate}: ${filename} and ${allUrls.get(candidate)}`);
    allUrls.set(candidate, filename);
  }
}

function convertBody(body, entry) {
  // The current archive uses ordinary Markdown, but keep the importer explicit
  // about the Jekyll constructs a future archived post could contain.
  const changes = [];
  let next = body.replace(/{%[-\s]*highlight\s+([^\s%]+)(?:\s+[^%]*)?%}\s*\n([\s\S]*?)\n\s*{%[-\s]*endhighlight\s*%}/g,
    (_, language, code) => {
      changes.push('highlight');
      return `\n\`\`\`${language}\n${code}\n\`\`\`\n`;
    });
  next = next.replace(/{%\s*(?:raw|endraw)\s*%}/g, () => {
    changes.push('raw');
    return '';
  });
  next = next.replace(/{{\s*site\.(url|baseurl)\s*}}/g, (_, field) => {
    changes.push(`site.${field}`);
    return field === 'url' ? 'https://julmar.com' : '';
  });
  next = next.replace(/{%\s*post_url\s+([^\s%]+)\s*%}/g, (_, id) => {
    changes.push('post_url');
    const target = bySourceId.get(id.replace(/^['"]|['"]$/g, ''));
    if (!target) throw new Error(`Unknown post_url ${id} in ${entry.filename}`);
    return target.url;
  });
  if (entry.filename === '2010-01-29-mvvm-binding-radiobutton-groups.markdown' && next.includes('</Border>```')) {
    // One original closing fence is attached to an XML closing tag. Splitting
    // the lines preserves every prose/code character while restoring the
    // intended Markdown boundary for the remainder of this long article.
    next = next.replace('</Border>```', '</Border>\n```');
    changes.push('formatting:separate-attached-closing-fence');
  }
  next = next.replace(/\]\(\.\.\/([^/\s)]+)\/\)/g, (match, slug) => {
    const target = bySlug.get(slug);
    if (!target) throw new Error(`Unknown relative post link ${match} in ${entry.filename}`);
    changes.push('links:resolve-relative-post-url');
    return `](${target.url})`;
  });
  if (/{%[\s\S]*?%}|{{\s*site\./.test(next)) throw new Error(`Unconverted Jekyll expression in ${entry.filename}`);
  return { body: next, changes };
}

await mkdir(targetDir, { recursive: true });
await mkdir(path.dirname(manifestPath), { recursive: true });
const posts = [];
for (const entry of entries) {
  const { body, changes } = convertBody(entry.parsed.content, entry);
  const sourceFrontmatter = entry.parsed.matter.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
  // Date-only strings are stable across local time zones and GitHub's UTC build.
  const frontmatter = sourceFrontmatter.replace(/^date:.*$/m, `date: ${JSON.stringify(entry.date)}`);
  const extra = `url: ${JSON.stringify(entry.url)}\nlegacyUrls: ${JSON.stringify(entry.legacyUrls)}`;
  const outputFilename = `${entry.sourceId}.md`;
  const output = `---\n${frontmatter}\n${extra}\n---\n${body}`;
  await writeFile(path.join(targetDir, outputFilename), output);
  const originalBodyHash = sha256(entry.parsed.content);
  const migratedBodyHash = sha256(body);
  if (changes.length === 0 && originalBodyHash !== migratedBodyHash) {
    throw new Error(`Article body changed unexpectedly: ${entry.filename}`);
  }
  posts.push({
    source: `_posts/${entry.filename}`,
    output: `src/content/blog/${outputFilename}`,
    title: entry.parsed.data.title,
    date: entry.date,
    originalDate: entry.originalDate,
    url: entry.url,
    legacyUrls: entry.legacyUrls,
    sourceSha256: sha256(entry.source),
    originalBodySha256: originalBodyHash,
    migratedBodySha256: migratedBodyHash,
    transformations: changes,
  });
}

const assets = [];
for (const directory of ['images', 'samples']) {
  await mkdir(path.join(root, 'public'), { recursive: true });
  await cp(path.join(root, directory), path.join(root, 'public', directory), { recursive: true });
  for (const file of await filesUnder(path.join(root, directory))) {
    const data = await readFile(file);
    assets.push({ path: `/${toPosix(path.relative(root, file))}`, bytes: data.length, sha256: sha256(data) });
  }
}

const manifest = {
  source: 'Original Jekyll _posts, images, samples, and checked-in _site route aliases',
  canonicalSite: 'https://julmar.com',
  postCount: posts.length,
  legacyAliasCount: posts.reduce((total, post) => total + post.legacyUrls.length, 0),
  assetCount: assets.length,
  posts,
  assets,
};
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Imported ${posts.length} posts, ${manifest.legacyAliasCount} legacy URL aliases, and ${assets.length} assets.`);
console.log(`Article body transformations: ${posts.reduce((total, post) => total + post.transformations.length, 0)}.`);
console.log('Manifest: src/data/migration-manifest.json');
