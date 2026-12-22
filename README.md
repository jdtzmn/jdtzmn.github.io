# jacob.daitzman.com

Personal site built with [Astro](https://astro.build) and [Tailwind CSS](https://tailwindcss.com), deployed as a static site to GitHub Pages.

## Requirements

- Node.js 26.0.0 (pinned in `.tool-versions`)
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
| `pnpm check`        | Run Astro type checks                          |
| `pnpm lint`         | Run oxlint                                     |
| `pnpm format`       | Format the repository with Prettier            |
| `pnpm format:check` | Verify formatting without changing files       |
| `pnpm test`         | Run Vitest unit tests                          |
| `pnpm test:e2e`     | Run Playwright browser and accessibility tests |

## Project structure

```text
src/
  layouts/BaseLayout.astro   Document shell, navigation, metadata and Tailwind entry
  pages/                     Home, work, about, writing, 404 and robots.txt
  styles/global.css          Tailwind CSS entry
  site.ts                    Site URL, name, description and navigation
astro.config.ts              Astro, sitemap, Tailwind and prefetch configuration
e2e/                         Playwright browser tests
.github/workflows/           CI checks and GitHub Pages deployment
```

## Pages and styling

Routes are standard Astro file-based pages in `src/pages/`. To add a page, create `src/pages/<name>.astro` and add its link to `site.nav` in `src/site.ts`.

Styling uses Tailwind CSS through the `@tailwindcss/vite` plugin. Write utility classes in the markup; `src/styles/global.css` only imports Tailwind.

## Deployment

Pushes to `main` run the full CI verification job and deploy `dist/` to GitHub Pages. Pull requests run the same checks without deploying.

## Worktrees

Port worktrees are supported for parallel branches (`port enter <branch>`). Worktree state is kept local by `.port/.gitignore`. This is a static site with no Compose stack, so run the dev server directly with `pnpm dev`.
