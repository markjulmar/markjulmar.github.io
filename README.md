# julmar.com Blog

Wandering in the Wilderness — Mark Smith's developer blog, built with Astro, Markdown, and MDX, and hosted on GitHub Pages at https://julmar.com.

## Develop locally

Use Node.js 24 (`nvm use` if you use nvm), then:

```sh
npm ci
npm run dev
```

Astro prints the local preview address. Draft posts are visible in the development server; production builds exclude them from pages, the homepage, feed, and sitemap.

## Write a post

Create a `.md` or `.mdx` file in `src/content/blog/`. Keep dates quoted so they remain independent of your machine's timezone. The `url` is explicit and must end in `.html`, preserving the archive's existing URL convention:

```yaml
---
title: "My next post"
date: "2026-12-04"
url: "/dotnet/2026/12/04/my-next-post.html"
description: "A brief description for the feed and search previews."
categories: dotnet
tags: [dotnet, development]
draft: true
---
```

Set `draft: false` (or remove it) when the article is ready to publish. Existing articles remain ordinary Markdown; MDX is optional.

For MDX, import components after the frontmatter and use them in your article:

```mdx
import Callout from '../../components/Callout.astro';
import Counter from '../../components/Counter';

# A useful example

<Callout title="Note">This component renders as static HTML.</Callout>

<Counter client:visible initialCount={0} />
```

`client:visible` loads interactive React code when the example becomes visible. Omit a client directive for static components. The unpublished `mdx-example.mdx` demonstrates both patterns. Preview it through the link on the local homepage. MDX treats braces and HTML-like tags as JSX, so keep code samples in fenced blocks; ordinary `.md` files do not have this restriction.

Put new images in `public/images/` and downloads in `public/samples/`; reference them as `/images/name.png` and `/samples/name.zip`.

## Validate and publish

```sh
npm run check
npm run test:mdx
npm run build
npm run verify
npm run preview
```

The MDX smoke test builds the example as a published article in an isolated `.astro/mdx-smoke/` output directory and verifies its components, browser assets, and feed rendering. It never publishes the draft. The production verifier checks the imported archive's exact `.html` routes, legacy redirects, asset hashes, local links, feed, sitemap, and draft exclusion. `node scripts/audit-content.mjs` additionally verifies the original migration's article text and recorded repairs.

Pull requests run checks and upload the static site as a workflow artifact. Pushes to `master` build and deploy with `.github/workflows/deploy.yml` once **Settings → Pages → Build and deployment → Source** is set to **GitHub Actions**. Keep **Custom domain** set to `julmar.com` and **Enforce HTTPS** enabled. The current DNS records do not change for this migration.

## Archive compatibility

All 110 live article URLs and the root image/download paths are retained. The 110 paths from the older checked-in `_site` output use dates one day earlier; static redirect pages send those aliases to the correct articles. On GitHub Pages these are HTML redirects, not server-issued HTTP 301 responses. Canonical URLs and feed links use `https://julmar.com`; imported Atom entry IDs retain their old identity so subscribers do not receive every article again.

The original Jekyll files (`_posts`, `_site`, `images`, `samples`, `_config.yml`, and Ruby files) remain as frozen migration inputs for review and reproducibility. Astro only publishes `dist/`; edit articles under `src/content/blog/`, not `_posts/`. `npm run migrate:legacy` is a one-time import/recovery tool and overwrites imported Markdown from those frozen originals. It does not overwrite new MDX articles.
