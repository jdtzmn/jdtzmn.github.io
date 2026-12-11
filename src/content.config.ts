import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const portfolio = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/portfolio' }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    // Chapters render in ascending order; the entry id is the anchor.
    order: z.number().int(),
    date: z.coerce.date().optional(),
    media: z
      .array(z.object({ src: z.string(), alt: z.string().min(1) }))
      .default([]),
    links: z
      .array(z.object({ label: z.string().min(1), href: z.url() }))
      .default([]),
    // Where this chapter's ink sits on the paper during transitions.
    paper: z
      .object({
        side: z.enum(['front', 'back']),
        region: z.string(),
      })
      .optional(),
    placeholder: z.boolean().default(false),
  }),
});

export const collections = { portfolio };
