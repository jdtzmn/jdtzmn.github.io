import { describe, expect, it } from 'vitest';
import { foldPose } from './pose';
import { buildSheet, createFoldedSheet, foldSheet } from './sheet';

const sheet = buildSheet();

const triangleAreas = (
  positions: Float32Array,
  index: Uint32Array,
): number[] => {
  const areas: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]!, index[i + 1]!, index[i + 2]!];
    const ab = [0, 1, 2].map(
      (k) => positions[b * 3 + k]! - positions[a * 3 + k]!,
    );
    const ac = [0, 1, 2].map(
      (k) => positions[c * 3 + k]! - positions[a * 3 + k]!,
    );
    const cross = [
      ab[1]! * ac[2]! - ab[2]! * ac[1]!,
      ab[2]! * ac[0]! - ab[0]! * ac[2]!,
      ab[0]! * ac[1]! - ab[1]! * ac[0]!,
    ];
    areas.push(0.5 * Math.hypot(cross[0]!, cross[1]!, cross[2]!));
  }
  return areas;
};

describe('buildSheet', () => {
  it('references only existing vertices and has no degenerate triangles', () => {
    expect(Math.max(...sheet.index)).toBeLessThan(sheet.vertexCount);
    const flat = createFoldedSheet(sheet);
    foldSheet(sheet, { angle: 0, radius: 0.1 }, flat);
    expect(
      Math.min(...triangleAreas(flat.positions, sheet.index)),
    ).toBeGreaterThan(0);
  });

  it('covers the whole sheet area when flat', () => {
    const flat = createFoldedSheet(sheet);
    foldSheet(sheet, { angle: 0, radius: 0.1 }, flat);
    const total = triangleAreas(flat.positions, sheet.index).reduce(
      (sum, area) => sum + area,
      0,
    );
    expect(total).toBeCloseTo(4, 5);
  });

  it('keeps UVs fixed in [0, 1] regardless of folding', () => {
    for (const value of sheet.uv) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it('has a vertex row exactly on the crease', () => {
    for (const vertex of sheet.creaseRow)
      expect(sheet.rest[vertex * 2 + 1]).toBe(0);
  });
});

describe('foldSheet', () => {
  it('is deterministic for repeated evaluation', () => {
    const params = foldPose(0.6);
    const a = foldSheet(sheet, params, createFoldedSheet(sheet));
    const b = foldSheet(sheet, params, createFoldedSheet(sheet));
    expect(a.positions).toEqual(b.positions);
  });

  it('approximately preserves material area at every sampled progress', () => {
    for (const amount of [0, 0.25, 0.5, 0.75, 1]) {
      const folded = foldSheet(
        sheet,
        foldPose(amount),
        createFoldedSheet(sheet),
      );
      const total = triangleAreas(folded.positions, sheet.index).reduce(
        (sum, area) => sum + area,
        0,
      );
      expect(total / 4).toBeGreaterThan(0.99);
      expect(total / 4).toBeLessThan(1.001);
    }
  });

  it('keeps every coordinate and normal finite', () => {
    for (const amount of [0, 0.5, 1]) {
      const folded = foldSheet(
        sheet,
        foldPose(amount),
        createFoldedSheet(sheet),
      );
      for (const value of [
        ...folded.positions,
        ...folded.normals,
        ...folded.ao,
      ]) {
        expect(Number.isFinite(value)).toBe(true);
      }
    }
  });
});

describe('foldPose', () => {
  it('starts flat and ends fully folded with a tight radius', () => {
    expect(foldPose(0).angle).toBe(0);
    expect(foldPose(1).angle).toBeCloseTo(Math.PI, 12);
    expect(foldPose(1).radius).toBeLessThan(foldPose(0).radius);
    expect(foldPose(1).radius).toBeGreaterThan(0);
  });

  it('is monotonic in angle', () => {
    let previous = -1;
    for (let i = 0; i <= 100; i++) {
      const { angle } = foldPose(i / 100);
      expect(angle).toBeGreaterThanOrEqual(previous);
      previous = angle;
    }
  });
});
