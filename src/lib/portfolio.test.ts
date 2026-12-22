import { describe, expect, test } from 'vitest';
import {
  formatDate,
  headingId,
  headingLevel,
  isValidHref,
  placeholderChapterIds,
  sortChapters,
  validateChapters,
} from './portfolio';

const chapter = (id: string, order: number, placeholder = false) => ({
  id,
  data: { order, placeholder },
});

describe('sortChapters', () => {
  test('sorts by order without mutating the input', () => {
    const chapters = [
      chapter('contact', 3),
      chapter('intro', 1),
      chapter('projects', 2),
    ];
    const sorted = sortChapters(chapters);

    expect(sorted.map((item) => item.id)).toEqual([
      'intro',
      'projects',
      'contact',
    ]);
    expect(chapters.map((item) => item.id)).toEqual([
      'contact',
      'intro',
      'projects',
    ]);
  });
});

describe('headingLevel', () => {
  test('uses h1 for the first chapter and h2 for the rest', () => {
    expect(headingLevel(0)).toBe('h1');
    expect(headingLevel(1)).toBe('h2');
  });
});

describe('headingId', () => {
  test('derives the heading id from the chapter id', () => {
    expect(headingId('projects')).toBe('projects-heading');
  });
});

describe('validateChapters', () => {
  test('accepts unique positive integer orders', () => {
    expect(
      validateChapters([chapter('intro', 1), chapter('projects', 2)]),
    ).toEqual([]);
  });

  test('reports duplicate orders', () => {
    expect(
      validateChapters([chapter('intro', 1), chapter('projects', 1)]),
    ).toEqual(['Chapters "intro" and "projects" share order 1.']);
  });

  test('reports non-positive and non-integer orders', () => {
    expect(
      validateChapters([chapter('intro', 0), chapter('projects', 1.5)]),
    ).toEqual([
      'Chapter "intro" must have a positive integer order.',
      'Chapter "projects" must have a positive integer order.',
    ]);
  });
});

describe('placeholderChapterIds', () => {
  test('returns only chapters marked as placeholders', () => {
    expect(
      placeholderChapterIds([
        chapter('intro', 1, true),
        chapter('projects', 2),
        chapter('contact', 3, true),
      ]),
    ).toEqual(['intro', 'contact']);
  });
});

describe('formatDate', () => {
  test('formats dates in UTC', () => {
    expect(formatDate(new Date('2026-12-21T00:00:00Z'))).toBe(
      'December 21, 2026',
    );
  });
});

describe('isValidHref', () => {
  test.each([
    ['https://example.com', true],
    ['http://example.com', true],
    ['mailto:hello@example.com', true],
    ['tel:+15555550123', true],
    ['/projects', true],
    ['#contact', true],
    ['', false],
    ['projects', false],
    ['//example.com', false],
    ['javascript:alert(1)', false],
  ])('%s -> %s', (href, expected) => {
    expect(isValidHref(href)).toBe(expected);
  });
});
