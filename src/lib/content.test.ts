import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
  placeholderChapterIds,
  sortChapters,
  validateChapters,
} from './portfolio';

interface RawChapter {
  id: string;
  data: {
    order: number;
    placeholder: boolean;
  };
}

const contentDir = fileURLToPath(
  new URL('../content/portfolio', import.meta.url),
);

function readChapters(): RawChapter[] {
  return readdirSync(contentDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const text = readFileSync(
        join(contentDir, entry.name, 'index.md'),
        'utf8',
      );
      const order = /^order:\s*(\d+)\s*$/m.exec(text)?.[1];
      const placeholder = /^placeholder:\s*(true|false)\s*$/m.exec(text)?.[1];

      if (order === undefined) {
        throw new Error(`Missing order frontmatter in ${entry.name}/index.md`);
      }

      return {
        id: entry.name,
        data: { order: Number(order), placeholder: placeholder === 'true' },
      };
    });
}

const chapters = readChapters();

describe('portfolio content', () => {
  test('has at least one chapter', () => {
    expect(chapters.length).toBeGreaterThan(0);
  });

  test('uses unique positive chapter orders', () => {
    expect(validateChapters(chapters)).toEqual([]);
  });

  test('starts with the intro chapter', () => {
    expect(sortChapters(chapters)[0]?.id).toBe('intro');
  });

  test('does not ship placeholder chapters from main', () => {
    if (process.env['GITHUB_REF'] !== 'refs/heads/main') {
      return;
    }

    expect(placeholderChapterIds(chapters)).toEqual([]);
  });
});
