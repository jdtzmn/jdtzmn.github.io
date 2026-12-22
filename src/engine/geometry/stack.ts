import { bendPoint, type Bend, type SectionPoint } from './bend';
import { creaseOcclusion, type Sheet } from './sheet';

export type Rect = { x0: number; y0: number; x1: number; y1: number };

/** Rigid motion in the desk plane: rotate by `angle` about the origin, then translate. */
export type Placement = { angle: number; x: number; y: number };

/**
 * The sheet after its committed folds. Every fold happens about a horizontal crease in
 * the stack's current frame; committing it turns and recentres the stack so the next
 * fold is again a horizontal crease. The most recent fold stays unbaked so it can
 * spring open slightly until the next fold presses it down.
 */
export type Stack = {
  sheet: Sheet;
  /** Every fold before `previous`, applied, in the frame `previous` was folded in. */
  basePositions: Float32Array;
  baseNormals: Float32Array;
  /** The latest fold, its frame's outline, and where that frame sits in the current one. */
  previous: { bend: Bend; bounds: Rect; placement: Placement } | null;
  /** Outline of the stack's bottom layer in the current frame. */
  bounds: Rect;
  /** Height of the top layer above the desk. */
  thickness: number;
  folds: number;
};

/** Per-vertex result of one evaluation, in the current frame. */
export type StackFrame = {
  positions: Float32Array;
  normals: Float32Array;
  /** Position before the live fold (x, y), and 1 where the paper is lifted off what lies below. */
  plane: Float32Array;
  /**
   * Crease occlusion on the concave side of the live fold: positive darkens the front
   * face, negative the back face.
   */
  crease: Float32Array;
};

export function createStack(sheet: Sheet): Stack {
  const basePositions = new Float32Array(sheet.vertexCount * 3);
  const baseNormals = new Float32Array(sheet.vertexCount * 3);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let vertex = 0; vertex < sheet.vertexCount; vertex++) {
    const x = sheet.rest[vertex * 2] ?? 0;
    const y = sheet.rest[vertex * 2 + 1] ?? 0;
    basePositions[vertex * 3] = x;
    basePositions[vertex * 3 + 1] = y;
    baseNormals[vertex * 3 + 2] = 1;
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return {
    sheet,
    basePositions,
    baseNormals,
    previous: null,
    bounds: { x0, y0, x1, y1 },
    thickness: 0,
    folds: 0,
  };
}

export function createStackFrame(sheet: Sheet): StackFrame {
  return {
    positions: new Float32Array(sheet.vertexCount * 3),
    normals: new Float32Array(sheet.vertexCount * 3),
    plane: new Float32Array(sheet.vertexCount * 3),
    crease: new Float32Array(sheet.vertexCount),
  };
}

/** Crease halfway up the stack, where folding it in half puts the edges together. */
export const middleCrease = (stack: Stack): number =>
  (stack.bounds.y0 + stack.bounds.y1) / 2;

/** A finished fold in half, pressed down to `creaseRadius` plus the stack's thickness. */
export function pressedFold(stack: Stack, creaseRadius: number): Bend {
  const crease = middleCrease(stack);
  return {
    crease,
    radius: creaseRadius + stack.thickness,
    angle: Math.PI,
    curl: 0,
    length: crease - stack.bounds.y0,
  };
}

function place(
  positions: Float32Array,
  normals: Float32Array,
  offset: number,
  placement: Placement,
): void {
  const c = Math.cos(placement.angle);
  const s = Math.sin(placement.angle);
  const x = positions[offset]!;
  const y = positions[offset + 1]!;
  positions[offset] = c * x - s * y + placement.x;
  positions[offset + 1] = s * x + c * y + placement.y;
  const nx = normals[offset]!;
  const ny = normals[offset + 1]!;
  normals[offset] = c * nx - s * ny;
  normals[offset + 1] = s * nx + c * ny;
}

/**
 * Applies the committed folds, the previous fold opened by `springback` radians, and
 * the live fold if there is one.
 */
export function evaluateStack(
  stack: Stack,
  live: Bend | null,
  springback: number,
  out: StackFrame,
): StackFrame {
  const { basePositions, baseNormals, previous } = stack;
  const { positions, normals, plane, crease } = out;
  const opened =
    previous === null
      ? null
      : { ...previous.bend, angle: previous.bend.angle - springback };
  const scratch: SectionPoint = { across: 0, up: 0, turn: 0 };

  for (let vertex = 0; vertex < stack.sheet.vertexCount; vertex++) {
    const offset = vertex * 3;
    if (opened !== null && previous !== null) {
      bendPoint(
        basePositions,
        baseNormals,
        opened,
        positions,
        normals,
        offset,
        scratch,
      );
      place(positions, normals, offset, previous.placement);
    } else {
      positions[offset] = basePositions[offset]!;
      positions[offset + 1] = basePositions[offset + 1]!;
      positions[offset + 2] = basePositions[offset + 2]!;
      normals[offset] = baseNormals[offset]!;
      normals[offset + 1] = baseNormals[offset + 1]!;
      normals[offset + 2] = baseNormals[offset + 2]!;
    }

    const y = positions[offset + 1]!;
    plane[offset] = positions[offset]!;
    plane[offset + 1] = y;
    // A springing-back flap must not receive its own shadow; it settles as it flattens.
    plane[offset + 2] =
      previous !== null && basePositions[offset + 1]! < previous.bend.crease
        ? Math.min(1, springback / 0.02)
        : 0;
    crease[vertex] = 0;
    if (live === null || y >= live.crease) continue;

    plane[offset + 2] = 1;
    // The concave side faces +Z before bending, whichever face of the sheet that is.
    const side = normals[offset + 2]! >= 0 ? 1 : -1;
    crease[vertex] = side * (1 - creaseOcclusion(live.crease - y, live.angle));
    bendPoint(positions, normals, live, positions, normals, offset, scratch);
  }
  return out;
}

/**
 * Commits a completed fold (angle PI about `bend.crease`), then turns the stack a
 * quarter and centres it so the next fold is again a horizontal crease.
 */
export function commitFold(stack: Stack, bend: Bend): Placement {
  const { previous } = stack;
  if (previous !== null) {
    const scratch: SectionPoint = { across: 0, up: 0, turn: 0 };
    for (let vertex = 0; vertex < stack.sheet.vertexCount; vertex++) {
      const offset = vertex * 3;
      bendPoint(
        stack.basePositions,
        stack.baseNormals,
        previous.bend,
        stack.basePositions,
        stack.baseNormals,
        offset,
        scratch,
      );
      place(stack.basePositions, stack.baseNormals, offset, previous.placement);
    }
  }

  const { x0, x1, y1 } = stack.bounds;
  const folded = { ...bend, angle: Math.PI };
  // A quarter turn maps (x, y) to (-y, x); then the folded outline is centred.
  const placement: Placement = {
    angle: Math.PI / 2,
    x: (y1 + bend.crease) / 2,
    y: -(x0 + x1) / 2,
  };
  const halfWidth = (y1 - bend.crease) / 2;
  const halfHeight = (x1 - x0) / 2;
  stack.previous = { bend: folded, bounds: { ...stack.bounds }, placement };
  stack.bounds = {
    x0: -halfWidth,
    y0: -halfHeight,
    x1: halfWidth,
    y1: halfHeight,
  };
  stack.thickness = Math.max(2 * bend.radius, stack.thickness);
  stack.folds++;
  return placement;
}
