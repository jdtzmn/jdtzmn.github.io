import { describe, expect, it } from 'vitest';
import {
  computeShadowProfile,
  createShadowProfile,
  foldCrossSection,
  profileY,
  type ProfileLight,
} from './shadowProfile';

const overhead: ProfileLight = { direction: [0, 0, 1], angularRadius: 0.05 };
const fromAbove = (elevation: number): ProfileLight => ({
  direction: [0, Math.cos(elevation), Math.sin(elevation)],
  angularRadius: 0.05,
});

const foldedAt17 = () =>
  computeShadowProfile(
    foldCrossSection({ angle: 1.7, radius: 0.1 }),
    fromAbove(1.1),
    createShadowProfile(),
  );

const binAt = (y: number) => {
  const profile = createShadowProfile();
  return Math.floor(
    ((y - profile.yMin) / (profile.yMax - profile.yMin)) * profile.size,
  );
};

describe('computeShadowProfile', () => {
  it('casts nothing while the sheet lies flat', () => {
    const profile = computeShadowProfile(
      foldCrossSection({ angle: 0, radius: 0.3 }),
      overhead,
      createShadowProfile(),
    );
    expect(Math.max(...profile.coverage)).toBe(0);
    expect(Math.max(...profile.occlusion)).toBe(0);
  });

  it('keeps every value finite and within range', () => {
    for (const angle of [0.3, 1.2, Math.PI / 2, 2.6, Math.PI]) {
      const profile = computeShadowProfile(
        foldCrossSection({ angle, radius: 0.05 }),
        fromAbove(1),
        createShadowProfile(),
      );
      for (const values of [profile.coverage, profile.occlusion]) {
        for (const value of values) {
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(1 + 1e-6);
        }
      }
      for (const value of profile.height)
        expect(Number.isFinite(value)).toBe(true);
    }
  });

  it('throws an upright flap’s shadow away from a light behind it', () => {
    // Flap standing straight up just below the crease, lit from +y at 45 degrees:
    // its 1-unit height should shade roughly 1 unit of plane on the -y side.
    const profile = computeShadowProfile(
      foldCrossSection({ angle: Math.PI / 2, radius: 0.001 }),
      fromAbove(Math.PI / 4),
      createShadowProfile(),
    );
    expect(profile.coverage[binAt(-0.5)]).toBeCloseTo(1, 5);
    expect(profile.coverage[binAt(0.5)]).toBe(0);
    expect(profile.coverage[binAt(-1.4)]).toBe(0);
  });

  it('widens the penumbra with occluder height', () => {
    const profile = computeShadowProfile(
      foldCrossSection({ angle: Math.PI / 2, radius: 0.001 }),
      fromAbove(Math.PI / 4),
      createShadowProfile(),
    );
    // The far edge comes from the top of the flap, so it is soft; the edge at the
    // foot of the flap is close to the plane, so it is nearly hard.
    const partial = (from: number, to: number) => {
      let count = 0;
      for (let bin = binAt(from); bin <= binAt(to); bin++) {
        const value = profile.coverage[bin]!;
        if (value > 0.02 && value < 0.98) count++;
      }
      return count;
    };
    expect(partial(-1.3, -0.7)).toBeGreaterThan(5 * partial(-0.2, 0.05));
  });

  it('darkens the plane under a flap leaning over it', () => {
    const profile = computeShadowProfile(
      foldCrossSection({ angle: 2.6, radius: 0.05 }),
      overhead,
      createShadowProfile(),
    );
    expect(profile.coverage[binAt(0.3)]).toBeGreaterThan(0.9);
    expect(profile.occlusion[binAt(0.3)]).toBeGreaterThan(0.3);
    expect(profile.occlusion[binAt(2)]).toBeLessThan(
      profile.occlusion[binAt(0.3)]!,
    );
  });

  it('is deterministic', () => {
    expect(foldedAt17()).toEqual(foldedAt17());
  });

  it('places bins across the configured range', () => {
    const profile = createShadowProfile(10, -1, 1);
    expect(profileY(profile, 0)).toBeCloseTo(-0.9);
    expect(profileY(profile, 9)).toBeCloseTo(0.9);
  });
});
