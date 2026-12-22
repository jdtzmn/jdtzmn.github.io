import type { FoldParams } from './fold';

export type FoldTuning = {
  /** Bend radius at the start of the fold, while the paper is still nearly flat. */
  startRadius: number;
  /** Bend radius at completion; keep above half the paper thickness plus clearance. */
  endRadius: number;
};

export const DEFAULT_TUNING: FoldTuning = {
  startRadius: 0.32,
  endRadius: 0.012,
};

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

export const smootherstep = (value: number): number => {
  const t = clamp01(value);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/**
 * Maps fold completion in [0, 1] to angle and radius. The angle eases in and out
 * so the lift starts gently and settles; the radius tightens toward the end so the
 * crease sharpens as the paper is pressed flat.
 */
export function foldPose(
  amount: number,
  tuning: FoldTuning = DEFAULT_TUNING,
): FoldParams {
  const t = clamp01(amount);
  return {
    angle: Math.PI * smootherstep(t),
    radius:
      tuning.startRadius +
      (tuning.endRadius - tuning.startRadius) * smootherstep(t),
  };
}
