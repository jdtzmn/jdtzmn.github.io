/**
 * A fold in progress, in the stack's own frame: the crease is the horizontal line
 * y = crease, everything above it stays on the desk, and the paper below it lifts
 * toward +Z and turns back over the fixed part.
 */
export type Bend = {
  crease: number;
  /** Radius of the bend at the crease; must stay above the stack thickness. */
  radius: number;
  /** Total turning from the crease to the far edge in radians; PI lays the flap back flat. */
  angle: number;
  /**
   * Share of the turning spread evenly along the rest of the flap instead of at the
   * crease, in [0, 1). A held sheet bows all the way to the fingers; a pressed one is
   * straight beyond the crease.
   */
  curl: number;
  /** Distance along the paper from the crease to the far edge. */
  length: number;
};

/** Point on the flap's cross-section, `s` along the paper from the crease. */
export type SectionPoint = {
  /** Distance travelled in -y from the crease. */
  across: number;
  /** Height above the desk. */
  up: number;
  /** Heading: 0 is flat, PI points back over the fixed part. */
  turn: number;
};

const EPSILON = 1e-9;

function advance(point: SectionPoint, length: number, curvature: number): void {
  if (length <= 0) return;
  const start = point.turn;
  if (Math.abs(curvature) < EPSILON) {
    point.across += length * Math.cos(start);
    point.up += length * Math.sin(start);
    return;
  }
  const end = start + curvature * length;
  point.across += (Math.sin(end) - Math.sin(start)) / curvature;
  point.up += (Math.cos(start) - Math.cos(end)) / curvature;
  point.turn = end;
}

/**
 * The flap is a tight arc at the crease, then a gentle arc to the far edge carrying the
 * curl, then straight beyond the edge. Constant-curvature pieces keep arc length exact.
 */
export function bendSection(
  s: number,
  bend: Bend,
  out: SectionPoint = { across: 0, up: 0, turn: 0 },
): SectionPoint {
  out.across = 0;
  out.up = 0;
  out.turn = 0;
  if (s <= 0 || bend.angle <= 0) {
    out.across = Math.max(s, 0);
    return out;
  }
  const radius = Math.max(bend.radius, EPSILON);
  const curl = Math.min(Math.max(bend.curl, 0), 0.95);
  const creaseTurn = bend.angle * (1 - curl);
  const creaseLength = Math.min(radius * creaseTurn, bend.length);
  const restLength = Math.max(bend.length - creaseLength, 0);
  const restTurn = bend.angle - creaseLength / radius;

  advance(out, Math.min(s, creaseLength), 1 / radius);
  if (s > creaseLength) {
    const along = Math.min(s - creaseLength, restLength);
    advance(out, along, restLength > EPSILON ? restTurn / restLength : 0);
  }
  if (s > creaseLength + restLength)
    advance(out, s - creaseLength - restLength, 0);
  return out;
}

/** Writes the bent position and normal of a point given in the stack frame. */
export function bendPoint(
  position: ArrayLike<number>,
  normal: ArrayLike<number>,
  bend: Bend,
  outPosition: Float32Array | number[],
  outNormal: Float32Array | number[],
  offset = 0,
  scratch: SectionPoint = { across: 0, up: 0, turn: 0 },
): void {
  const x = position[offset] ?? 0;
  const y = position[offset + 1] ?? 0;
  const z = position[offset + 2] ?? 0;
  const nx = normal[offset] ?? 0;
  const ny = normal[offset + 1] ?? 0;
  const nz = normal[offset + 2] ?? 1;
  if (y >= bend.crease || bend.angle <= 0) {
    outPosition[offset] = x;
    outPosition[offset + 1] = y;
    outPosition[offset + 2] = z;
    outNormal[offset] = nx;
    outNormal[offset + 1] = ny;
    outNormal[offset + 2] = nz;
    return;
  }
  const point = bendSection(bend.crease - y, bend, scratch);
  // The local frame turns about x by -turn; layers above the base plane ride along it.
  const c = Math.cos(point.turn);
  const s = Math.sin(point.turn);
  outPosition[offset] = x;
  outPosition[offset + 1] = bend.crease - point.across + z * s;
  outPosition[offset + 2] = point.up + z * c;
  outNormal[offset] = nx;
  outNormal[offset + 1] = ny * c + nz * s;
  outNormal[offset + 2] = -ny * s + nz * c;
}

/** Height of the far edge's cross-section, for a bend applied to a flat stack. */
export function bendEdge(bend: Bend): SectionPoint {
  return bendSection(bend.length, bend);
}
