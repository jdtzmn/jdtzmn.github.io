import { describe, expect, it } from 'vitest';
import { foldPoint, MIN_RADIUS } from './fold';

const angles = [0, 0.1, Math.PI / 4, Math.PI / 2, 2.5, Math.PI];
const radii = [0.5, 0.2, 0.05, 0.012, MIN_RADIUS, 0];
const ys = [-1, -0.7, -0.31, -0.12, -0.01, 0, 0.4, 1];

describe('foldPoint', () => {
  it('is the identity at angle zero', () => {
    for (const radius of radii) {
      for (const y of ys) {
        expect(foldPoint(0.3, y, { angle: 0, radius }).position).toEqual([
          0.3,
          y,
          0,
        ]);
      }
    }
  });

  it('keeps the upper half fixed', () => {
    expect(foldPoint(0.5, 0.75, { angle: 2, radius: 0.1 })).toEqual({
      position: [0.5, 0.75, 0],
      normal: [0, 0, 1],
    });
  });

  it('never changes x and always returns finite values, even for a zero radius', () => {
    for (const angle of angles) {
      for (const radius of radii) {
        for (const y of ys) {
          const { position, normal } = foldPoint(-0.4, y, { angle, radius });
          expect(position[0]).toBe(-0.4);
          for (const value of [...position, ...normal])
            expect(Number.isFinite(value)).toBe(true);
        }
      }
    }
  });

  it('returns unit normals', () => {
    for (const angle of angles) {
      for (const y of ys) {
        const [nx, ny, nz] = foldPoint(0, y, { angle, radius: 0.2 }).normal;
        expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 12);
      }
    }
  });

  it('is continuous across the crease and at the end of the arc', () => {
    for (const angle of angles) {
      for (const radius of [0.3, 0.05]) {
        const params = { angle, radius };
        const eps = 1e-9;
        const arcEnd = -radius * angle;
        for (const y of [0, arcEnd]) {
          const a = foldPoint(0, y + eps, params).position;
          const b = foldPoint(0, y - eps, params).position;
          expect(Math.hypot(a[1] - b[1], a[2] - b[2])).toBeLessThan(1e-7);
        }
      }
    }
  });

  it('preserves arc length along the paper', () => {
    const params = { angle: 2.2, radius: 0.18 };
    const steps = 4000;
    let length = 0;
    let previous = foldPoint(0, 0, params).position;
    for (let i = 1; i <= steps; i++) {
      const next = foldPoint(0, -i / steps, params).position;
      length += Math.hypot(next[1] - previous[1], next[2] - previous[2]);
      previous = next;
    }
    expect(length).toBeCloseTo(1, 3);
  });

  it('folds the far edge over the fixed half, offset by 2r in z, at angle PI', () => {
    const radius = 0.05;
    const { position, normal } = foldPoint(0, -1, { angle: Math.PI, radius });
    expect(position[1]).toBeCloseTo(1 - Math.PI * radius, 12);
    expect(position[2]).toBeCloseTo(2 * radius, 12);
    expect(normal[2]).toBeCloseTo(-1, 12);
  });

  it('lifts the lower half toward the viewer (+Z)', () => {
    const { position } = foldPoint(0, -0.5, {
      angle: Math.PI / 2,
      radius: 0.1,
    });
    expect(position[2]).toBeGreaterThan(0);
  });
});
