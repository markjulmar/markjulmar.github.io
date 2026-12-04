import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

// Exercise a published MDX article (including its React example and Atom
// content) in a separate output directory. Production still excludes the draft.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const astroRoot = dirname(fileURLToPath(import.meta.resolve('astro/package.json')));
const astroPackage = JSON.parse(readFileSync(join(astroRoot, 'package.json'), 'utf8'));
const result = spawnSync(process.execPath, [
  join(astroRoot, astroPackage.bin.astro), 'build', '--outDir', '.astro/mdx-smoke',
], {
  cwd: root,
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1', MDX_SMOKE_TEST: '1' },
  encoding: 'utf8',
});
if (result.status !== 0) {
  process.stderr.write(result.stdout ?? '');
  process.stderr.write(result.stderr ?? '');
  process.exit(result.status ?? 1);
}
const output = join(root, '.astro/mdx-smoke');
const article = readFileSync(join(output, 'examples/mdx.html'), 'utf8');
assert.match(article, /A reusable note/, 'MDX Astro component must render');
assert.match(article, /Increment/, 'MDX React component must server-render');
assert.match(article, /client="visible"/, 'Interactive example must have browser hydration');
for (const attribute of ['component-url', 'renderer-url']) {
  const asset = article.match(new RegExp(`${attribute}="([^"]+)"`))?.[1];
  assert.ok(asset && existsSync(join(output, asset)), `Missing MDX ${attribute} asset`);
}
const feed = readFileSync(join(output, 'feed.xml'), 'utf8');
assert.match(feed, /MDX example \(unpublished draft\)/);
assert.match(feed, /Count:/, 'MDX React content must be included in the Atom feed');
assert.match(feed, /Increment/);
assert.doesNotMatch(feed, /&lt;script\b|&lt;astro-island\b/, 'Atom content must exclude browser scripts');
console.log('Verified published MDX, Astro components, React hydration assets, and full-content Atom rendering.');
