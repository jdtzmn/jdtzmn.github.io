# jdtzmn.github.io

Personal portfolio site built with [Astro](https://astro.build) and deployed as a static site to GitHub Pages.

## Requirements

- Node.js 24.16.0 (pinned in `.tool-versions`)
- pnpm 12.29.0 (declared in `package.json`; use `corepack pnpm` if pnpm is not on your `PATH`)
- Chromium for Playwright (`pnpm exec playwright install chromium`)

## Getting started

```bash
pnpm install
pnpm dev
```

## Commands

| Command             | Description                                    |
| ------------------- | ---------------------------------------------- |
| `pnpm dev`          | Start the Astro dev server                     |
| `pnpm build`        | Build the static site into `dist/`             |
| `pnpm preview`      | Preview the production build                   |
| `pnpm check`        | Run Astro type and content checks              |
| `pnpm lint`         | Run oxlint                                     |
| `pnpm format`       | Format the repository with Prettier            |
| `pnpm format:check` | Verify formatting without changing files       |
| `pnpm test`         | Run Vitest unit and content checks             |
| `pnpm test:e2e`     | Run Playwright browser and accessibility tests |

## Project structure

```text
src/
  components/          Chapter navigation and chapter section components
  content/portfolio/   One folder per chapter, with its index.md and images
  layouts/             Base document layout, metadata and global styles
  lib/                 Pure helpers for chapter ordering, validation and formatting
  pages/               Astro pages and static endpoints
  styles/              Global CSS and design tokens
  content.config.ts    Content collection loader and frontmatter schema
  site.ts              Site-wide metadata (URL, title, description, nav label)
public/                Static files served from the site root
e2e/                   Playwright browser tests
.github/workflows/     CI checks and GitHub Pages deployment
```

## Authoring a chapter

Chapters live at `src/content/portfolio/<id>/index.md`. The folder name becomes the section anchor (`#<id>`). Keep the `intro` chapter first and give every chapter a unique positive integer `order`.

```yaml
---
title: Projects
summary: A short lead sentence for the chapter.
order: 2
date: 2026-12-21 # optional
placeholder: false
media:
  - src: ./screenshot.png # optional, relative to this file
    alt: Description of the image
links:
  - label: Example
    href: https://example.com
---
```

Frontmatter is validated by `src/content.config.ts`. Images declared in `media` are resolved relative to the chapter file and optimized by Astro. Link `href` values may be absolute `http(s)`, `mailto:`, or `tel:` URLs, site-relative paths such as `/projects`, or fragments such as `#contact`.

Set `placeholder: true` for draft chapters. The unit tests fail on `main` while placeholder chapters remain, so draft copy cannot ship unnoticed.

## Deployment

Pushes to `main` run the full CI verification job and deploy `dist/` to GitHub Pages. Pull requests run the same checks without deploying.

## Worktrees

Port worktrees are supported for parallel branches (`port enter <branch>`). Worktree state is kept local by `.port/.gitignore`. This is a static site with no Compose stack, so run the dev server directly with `pnpm dev`.
