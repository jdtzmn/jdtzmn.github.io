import { bendSection, type Bend } from './bend';
import { foldPoint, type FoldParams } from './fold';

/**
 * Shadow and sky occlusion on the desk plane (z = 0), which also holds the fixed
 * half of the sheet. The fold is identical for every x, so both depend only on
 * world y and are stored as a 1D profile instead of being rendered from a shadow map.
 */
export type ShadowProfile = {
  size: number;
  yMin: number;
  yMax: number;
  /** Fraction of the key light blocked, in [0, 1]. */
  coverage: Float32Array;
  /** Cosine-weighted fraction of the sky blocked, in [0, 1]. */
  occlusion: Float32Array;
  /** Height of the nearest occluder along the key light; used to place and soften the side edges. */
  height: Float32Array;
};

export type ProfileLight = {
  /** Unit vector pointing toward the key light; z must be positive. */
  direction: readonly [number, number, number];
  /** Angular radius of the light in radians; larger lights give wider penumbrae. */
  angularRadius: number;
};

/** Cross-section of the lifted flap; identical for every x across the sheet's width. */
export type CrossSection = {
  /** Length along the paper from the crease to the far edge. */
  length: number;
  halfWidth: number;
  /** World (y, z) of the point `s` along the paper from the crease. */
  point(s: number): readonly [number, number];
};

export const foldCrossSection = (
  params: FoldParams,
  halfLength = 1,
  halfWidth = 1,
): CrossSection => ({
  length: halfLength,
  halfWidth,
  point: (s) => {
    const { position } = foldPoint(0, -s, params);
    return [position[1], position[2]];
  },
});

export const bendCrossSection = (
  bend: Bend,
  halfWidth: number,
): CrossSection => ({
  length: bend.length,
  halfWidth,
  point: (s) => {
    const point = bendSection(s, bend);
    return [bend.crease - point.across, point.up];
  },
});

/** Occluders lower than this are the sheet lying on the plane, not something above it. */
const CONTACT_EPSILON = 1e-3;
const CURVE_SAMPLES = 192;
const LIGHT_SAMPLES = 48;
/** Fraction of sky blocked by an occluder of the sheet's width, as seen from distance d. */
const widthFactor = (halfWidth: number, d: number): number =>
  (2 / Math.PI) * Math.atan(halfWidth / Math.max(d, 1e-6));

export function createShadowProfile(
  size = 1024,
  yMin = -3.5,
  yMax = 2.5,
): ShadowProfile {
  return {
    size,
    yMin,
    yMax,
    coverage: new Float32Array(size),
    occlusion: new Float32Array(size),
    height: new Float32Array(size),
  };
}

export const profileY = (profile: ShadowProfile, bin: number): number =>
  profile.yMin + ((bin + 0.5) / profile.size) * (profile.yMax - profile.yMin);

/** Samples the lifted part of the fold's cross-section (y, z), ordered from the crease. */
function sampleCurve(section: CrossSection): {
  y: Float32Array;
  z: Float32Array;
  count: number;
} {
  const y = new Float32Array(CURVE_SAMPLES + 1);
  const z = new Float32Array(CURVE_SAMPLES + 1);
  let count = 0;
  for (let i = 0; i <= CURVE_SAMPLES; i++) {
    const [py, pz] = section.point((section.length * i) / CURVE_SAMPLES);
    if (pz <= CONTACT_EPSILON) continue;
    y[count] = py;
    z[count] = pz;
    count++;
  }
  return { y, z, count };
}

export function computeShadowProfile(
  section: CrossSection,
  light: ProfileLight,
  out: ShadowProfile,
): ShadowProfile {
  out.coverage.fill(0);
  out.occlusion.fill(0);
  out.height.fill(0);

  const curve = sampleCurve(section);
  if (curve.count === 0) return out;

  const [, ly, lz] = light.direction;
  // Tilt of the light from vertical within the cross-section plane.
  const tilt = Math.atan2(ly, lz);
  const binScale = out.size / (out.yMax - out.yMin);
  const toBin = (y: number): number => (y - out.yMin) * binScale - 0.5;

  // Key light: the cross-section is a connected curve, so its shadow along any one
  // direction is the interval between its extreme projections. Averaging the intervals
  // of directions across the light's disc gives a penumbra that widens with height.
  let totalWeight = 0;
  for (let k = 0; k < LIGHT_SAMPLES; k++) {
    const u = ((k + 0.5) / LIGHT_SAMPLES) * 2 - 1;
    const weight = Math.sqrt(1 - u * u);
    const slope = Math.tan(tilt + u * light.angularRadius);
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < curve.count; i++) {
      const projected = curve.y[i]! - slope * curve.z[i]!;
      if (projected < low) low = projected;
      if (projected > high) high = projected;
    }
    const first = Math.max(0, Math.ceil(toBin(low)));
    const last = Math.min(out.size - 1, Math.floor(toBin(high)));
    for (let bin = first; bin <= last; bin++) out.coverage[bin]! += weight;
    totalWeight += weight;
  }
  for (let bin = 0; bin < out.size; bin++) out.coverage[bin]! /= totalWeight;

  // Occluder height along the central direction, for the side edges of the shadow.
  const slope = Math.tan(tilt);
  for (let i = 1; i < curve.count; i++) {
    const a = toBin(curve.y[i - 1]! - slope * curve.z[i - 1]!);
    const b = toBin(curve.y[i]! - slope * curve.z[i]!);
    const first = Math.max(0, Math.ceil(Math.min(a, b)));
    const last = Math.min(out.size - 1, Math.floor(Math.max(a, b)));
    for (let bin = first; bin <= last; bin++) {
      const t = b === a ? 0 : (bin - a) / (b - a);
      const h = curve.z[i - 1]! + (curve.z[i]! - curve.z[i - 1]!) * t;
      if (out.height[bin] === 0 || h < out.height[bin]!) out.height[bin] = h;
    }
  }
  // Penumbra bins outside the central shadow borrow the nearest known height.
  let previous = 0;
  for (let bin = 0; bin < out.size; bin++) {
    if (out.height[bin]! > 0) previous = out.height[bin]!;
    else if (out.coverage[bin]! > 0) out.height[bin] = previous;
  }
  previous = 0;
  for (let bin = out.size - 1; bin >= 0; bin--) {
    if (out.height[bin]! > 0) previous = out.height[bin]!;
    else if (out.coverage[bin]! > 0 && previous > 0) out.height[bin] = previous;
  }

  // Sky occlusion: in the cross-section the curve blocks one interval of directions
  // above each plane point; its cosine-weighted size is (sin max - sin min) / 2.
  for (let bin = 0; bin < out.size; bin++) {
    const y = profileY(out, bin);
    let low = Infinity;
    let high = -Infinity;
    let nearest = Infinity;
    for (let i = 0; i < curve.count; i += 2) {
      const dy = curve.y[i]! - y;
      const distance = Math.hypot(dy, curve.z[i]!);
      const sine = dy / distance;
      if (sine < low) low = sine;
      if (sine > high) high = sine;
      if (distance < nearest) nearest = distance;
    }
    out.occlusion[bin] =
      ((high - low) / 2) * widthFactor(section.halfWidth, nearest);
  }

  return out;
}
