#!/usr/bin/env node
/** Verify article text, old route coverage, and exact downloadable/image bytes. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await readFile(path.join(root, 'src/data/migration-manifest.json'), 'utf8'));
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const sourceFiles = (await readdir(path.join(root, '_posts'))).filter((name) => /\.(?:markdown|md|mdx)$/i.test(name));
assert.equal(manifest.posts.length, sourceFiles.length, 'Every original article must be imported');
const urls = new Set();
const permittedTransformations = new Set([
  'highlight', 'raw', 'site.url', 'site.baseurl', 'post_url',
  'formatting:separate-attached-closing-fence', 'links:resolve-relative-post-url',
]);

// Link target repairs and line-boundary repairs must leave all article words
// and code characters intact. Exact hashes below also protect untouched bodies.
function articleCharacters(body) {
  return body.replace(/\]\([^)]*\)/g, '](LINK)').replace(/\s/g, '');
}

function checkCodeFences(body, filename) {
  let open;
  for (const [index, line] of body.split('\n').entries()) {
    const match = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (!match) continue;
    const [, marker, info] = match;
    if (!open) open = { marker: marker[0], length: marker.length, line: index + 1 };
    else if (marker[0] === open.marker && marker.length >= open.length && info.trim() === '') open = undefined;
  }
  assert.equal(open, undefined, `Unclosed code fence in ${filename} at ${open?.line}`);
}

let exactBodies = 0;
for (const post of manifest.posts) {
  const original = await readFile(path.join(root, post.source), 'utf8');
  const migrated = await readFile(path.join(root, post.output), 'utf8');
  const sourceArticle = matter(original);
  const targetArticle = matter(migrated);
  assert.equal(sha256(original), post.sourceSha256, `Original archive changed: ${post.source}`);
  assert.equal(sha256(sourceArticle.content), post.originalBodySha256, `Original body hash: ${post.source}`);
  assert.equal(sha256(targetArticle.content), post.migratedBodySha256, `Migrated body changed: ${post.output}`);
  assert.equal(targetArticle.data.title, sourceArticle.data.title, `Article title changed: ${post.output}`);
  assert.equal(targetArticle.data.categories, sourceArticle.data.categories, `Article categories changed: ${post.output}`);
  assert.equal(targetArticle.data.tags, sourceArticle.data.tags, `Article tags changed: ${post.output}`);
  assert.equal(targetArticle.data.date, post.date, `Timezone-stable date changed: ${post.output}`);
  assert.equal(targetArticle.data.url, post.url, `Canonical URL changed: ${post.output}`);
  assert.deepEqual(targetArticle.data.legacyUrls, post.legacyUrls, `Legacy URL coverage changed: ${post.output}`);
  for (const transformation of post.transformations) {
    assert(permittedTransformations.has(transformation), `Unexpected content transformation ${transformation}`);
  }
  if (post.transformations.length === 0) {
    assert.equal(targetArticle.content, sourceArticle.content, `Article body is not identical: ${post.output}`);
    exactBodies++;
  } else {
    assert.equal(articleCharacters(targetArticle.content), articleCharacters(sourceArticle.content), `Article prose or code changed: ${post.output}`);
  }
  checkCodeFences(targetArticle.content, post.output);
  for (const url of [post.url, ...post.legacyUrls]) {
    assert(url.startsWith('/') && url.endsWith('.html'), `Unexpected archived URL shape: ${url}`);
    assert(!urls.has(url), `Duplicate archived URL: ${url}`);
    urls.add(url);
  }
}

for (const asset of manifest.assets) {
  const original = await readFile(path.join(root, asset.path));
  const migrated = await readFile(path.join(root, 'public', asset.path));
  assert.equal(original.length, asset.bytes, `Original asset size changed: ${asset.path}`);
  assert.equal(sha256(original), asset.sha256, `Original asset bytes changed: ${asset.path}`);
  assert.equal(sha256(migrated), asset.sha256, `Public asset bytes changed: ${asset.path}`);
}

console.log(`Verified ${manifest.posts.length} articles: ${exactBodies} exact bodies; remaining bodies preserve all prose/code with recorded formatting/link repairs.`);
console.log(`Verified ${urls.size} archived routes and ${manifest.assets.length} byte-identical assets.`);
