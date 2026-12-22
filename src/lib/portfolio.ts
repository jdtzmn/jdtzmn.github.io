export interface ChapterLike {
  id: string;
  data: {
    order: number;
    placeholder?: boolean;
  };
}

export function sortChapters<T extends { data: { order: number } }>(
  chapters: readonly T[],
): T[] {
  return [...chapters].toSorted((a, b) => a.data.order - b.data.order);
}

export function headingLevel(index: number): 'h1' | 'h2' {
  return index === 0 ? 'h1' : 'h2';
}

export function headingId(chapterId: string): string {
  return `${chapterId}-heading`;
}

export function validateChapters(chapters: readonly ChapterLike[]): string[] {
  const errors: string[] = [];
  const byOrder = new Map<number, string>();

  for (const chapter of chapters) {
    const { order } = chapter.data;

    if (!Number.isInteger(order) || order < 1) {
      errors.push(
        `Chapter "${chapter.id}" must have a positive integer order.`,
      );
    }

    const existing = byOrder.get(order);
    if (existing) {
      errors.push(
        `Chapters "${existing}" and "${chapter.id}" share order ${order}.`,
      );
    } else {
      byOrder.set(order, chapter.id);
    }
  }

  return errors;
}

export function assertValidChapters(chapters: readonly ChapterLike[]): void {
  const errors = validateChapters(chapters);

  if (errors.length > 0) {
    throw new Error(`Invalid portfolio chapters:\n${errors.join('\n')}`);
  }
}

export function placeholderChapterIds(
  chapters: readonly ChapterLike[],
): string[] {
  return chapters
    .filter((chapter) => chapter.data.placeholder === true)
    .map((chapter) => chapter.id);
}

export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('en', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(date);
}

export function isValidHref(value: string): boolean {
  if (value.startsWith('#')) {
    return true;
  }

  if (value.startsWith('/') && !value.startsWith('//')) {
    return true;
  }

  try {
    const url = new URL(value);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol);
  } catch {
    return false;
  }
}
