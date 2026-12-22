export type FoldParams = {
  /** Fold angle in radians; 0 is flat, PI is folded flat onto the fixed half. */
  angle: number;
  /** Bend radius of the crease; clamped to MIN_RADIUS because it must never be zero. */
  radius: number;
};

export type FoldedPoint = {
  position: [number, number, number];
  normal: [number, number, number];
};

export const MIN_RADIUS = 1e-4;

/**
 * Horizontal crease at y = 0 with the upper half (y >= 0) fixed. The lower half
 * follows a circular arc of length L = r * a, then continues along the tangent.
 * Arc length is preserved and x never changes. Front normals point +Z when flat.
 */
export function foldPoint(
  x: number,
  y: number,
  params: FoldParams,
): FoldedPoint {
  if (y >= 0) return { position: [x, y, 0], normal: [0, 0, 1] };

  const { angle } = params;
  const radius = Math.max(params.radius, MIN_RADIUS);
  const s = -y;
  const arcLength = radius * angle;

  if (s <= arcLength) {
    const t = s / radius;
    return {
      position: [x, -radius * Math.sin(t), radius * (1 - Math.cos(t))],
      normal: [0, Math.sin(t), Math.cos(t)],
    };
  }

  const d = s - arcLength;
  return {
    position: [
      x,
      -radius * Math.sin(angle) - d * Math.cos(angle),
      radius * (1 - Math.cos(angle)) + d * Math.sin(angle),
    ],
    normal: [0, Math.sin(angle), Math.cos(angle)],
  };
}
