import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { isValidHref } from './lib/portfolio';

const portfolio = defineCollection({
  loader: glob({
    pattern: '*/index.md',
    base: './src/content/portfolio',
    generateId: ({ entry }) => entry.replace(/\/index\.md$/, ''),
  }),
  schema: ({ image }) =>
    z.object({
      title: z.string().min(1),
      summary: z.string().min(1),
      // Chapters render in ascending order; the entry id is the anchor.
      order: z.number().int().positive(),
      date: z.coerce.date().optional(),
      media: z
        .array(z.object({ src: image(), alt: z.string().min(1) }))
        .default([]),
      links: z
        .array(
          z.object({
            label: z.string().min(1),
            href: z.string().min(1).refine(isValidHref, {
              message:
                'Expected an absolute URL, site-relative path, or fragment.',
            }),
          }),
        )
        .default([]),
      placeholder: z.boolean().default(false),
    }),
});

export const collections = { portfolio };
