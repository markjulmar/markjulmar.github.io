# julmar.com

Julmar — Mark Smith's software architecture and applied AI site, built with Astro, Markdown, and MDX, and hosted on GitHub Pages at https://julmar.com. The original Wandering in the Wilderness blog remains a section of the site.

## Develop locally

Use Node.js 24 (`nvm use` if you use nvm), then:

```sh
npm ci
npm run dev
```

Astro prints the local preview address. Draft posts are visible in the development server; production builds exclude them from pages, the homepage, Blog archive, feed, and sitemap.

## Site structure

- `/` — the main business/profile homepage.
- `/about/` — Mark's background and current focus.
- `/work/` — companies helped across Mark's career, followed by selected public projects.
- `/blog/` — the full blog archive; existing article URLs remain unchanged.
- `/contact/` — a project enquiry form delivered to `support@julmar.com`.

Global branding and navigation live in `src/data/site.ts`; project summaries and repository links live in `src/data/projects.ts`. The legacy blog/feed identity stays in `src/lib/blog.ts`. The supplied logo is preserved as native vector paths under `public/brand/`, without its old training tagline. Its replacement tagline is editable HTML. Hero artwork is in `src/assets/` and is optimized to responsive WebP during the build; its generation prompt is in `docs/design/hero-prompt.txt`. Fonts are self-hosted.

The Work page's company names, career context, and logo paths live in `src/data/companies.ts`. The self-hosted company marks are in `public/brand/companies/`, with source provenance in `docs/design/asset-notes.txt`.

## Contact form

GitHub Pages serves static files, so the form uses [FormSubmit](https://formsubmit.co/) to deliver enquiries to `support@julmar.com`. It uses a standard HTML POST, so it works without JavaScript. The provider handles its spam check and redirects successful submissions to `/contact/thanks/`. Native required/email validation, a honeypot, and the provider's default reCAPTCHA remain enabled. There are no mail credentials or API keys in the site.

**One-time activation is required:** after deployment, submit a test through `/contact/`, complete the provider's spam check, and follow the confirmation link sent to `support@julmar.com` (check spam too). Confirm that the test arrives and that a subsequent submission returns to the thank-you page. Until that confirmation is complete, delivery is not verified; FormSubmit holds submissions awaiting activation. The activation email can provide a random endpoint token to replace the email address in the public action URL. Update `src/data/contact.ts` if using that token or changing providers. Keep its thank-you URL absolute and HTTPS.

The success page is excluded from the sitemap and marked `noindex`. A real end-to-end delivery test needs access to the recipient mailbox and is separate from the automated build checks. See the provider's [setup](https://formsubmit.co/) and [documentation](https://formsubmit.co/documentation).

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

`client:visible` loads interactive React code when the example becomes visible. Omit a client directive for static components. The unpublished `mdx-example.mdx` demonstrates both patterns. Preview it through the link on the local Blog archive at `/blog/`. MDX treats braces and HTML-like tags as JSX, so keep code samples in fenced blocks; ordinary `.md` files do not have this restriction.

Put new images in `public/images/` and downloads in `public/samples/`; reference them as `/images/name.png` and `/samples/name.zip`.

## Validate and publish

```sh
npm run check
npm run test:mdx
npm run build
npm run verify
npm run preview
```

The MDX smoke test builds the example as a published article in an isolated `.astro/mdx-smoke/` output directory and verifies its components, browser assets, and feed rendering. It never publishes the draft. The production verifier checks the imported archive's exact `.html` routes, legacy redirects, asset hashes, local links, feed, sitemap, draft exclusion, and all 41 original ZIP downloads against their original hashes in both `public/` and the build output.

Pull requests run checks and upload the static site as a workflow artifact. Pushes to `master` build and deploy with `.github/workflows/deploy.yml` once **Settings → Pages → Build and deployment → Source** is set to **GitHub Actions**. Keep **Custom domain** set to `julmar.com` and **Enforce HTTPS** enabled. The current DNS records do not change for this migration.

## Archive compatibility

All 110 live article URLs and the root image/download paths are retained. The 110 paths from the older checked-in `_site` output use dates one day earlier; static redirect pages send those aliases to the correct articles. On GitHub Pages these are HTML redirects, not server-issued HTTP 301 responses. Canonical URLs and feed links use `https://julmar.com`; imported Atom entry IDs retain their old identity so subscribers do not receive every article again.

Astro only publishes `dist/`. The maintained article sources are in `src/content/blog/`, pages are in `src/pages/`, and public images/downloads are in `public/`. The obsolete Jekyll pages, duplicate post/image sources, generated HTML, Ruby dependencies, and completed migration scripts have been removed. Their originals remain available in Git history before the cleanup.

All 41 original sample ZIPs are retained in `public/samples/` and are served at their existing `/samples/` URLs. The 82 byte-identical, unpublished copies formerly under `samples/` and `_site/samples/` have been removed. Edit or add downloads in `public/samples/`; the `_site/` ignore rule prevents accidentally committing old generated output again.

`src/data/migration-manifest.json` remains an active compatibility baseline: verification uses its historical URLs and asset hashes, and the Atom feed uses it to preserve imported entry identities. The published custom-domain marker is `public/CNAME`; keep it set to `julmar.com`.
