import { buildSheet } from './sheet';
import {
  commitFold,
  createStack,
  createStackFrame,
  evaluateStack,
  pressedFold,
} from './stack';

/**
 * The part of the sheet that lies on top, face up, after a number of folds in half,
 * described in rest coordinates so content can be printed there the right way up.
 */
export type Panel = {
  face: 'front' | 'back';
  /** Rest position of the panel's centre. */
  center: [number, number];
  /** Rest directions that end up pointing right and up on screen. */
  right: [number, number];
  up: [number, number];
  /** Size of the panel as seen, in sheet units. */
  width: number;
  height: number;
};

export function topPanel(
  width: number,
  height: number,
  folds: number,
  creaseRadius: number,
): Panel {
  const sheet = buildSheet({
    width,
    height,
    columns: 32,
    rows: 64,
    refineY: [],
  });
  const stack = createStack(sheet);
  for (let fold = 0; fold < folds; fold++)
    commitFold(stack, pressedFold(stack, creaseRadius));
  const { positions, normals } = evaluateStack(
    stack,
    null,
    0,
    createStackFrame(sheet),
  );
  const { x0, y0, x1, y1 } = stack.bounds;
  const columns = 33;

  // The highest vertex near the middle belongs to the top layer.
  let top = -1;
  for (let vertex = 0; vertex < sheet.vertexCount; vertex++) {
    const column = vertex % columns;
    if (column === columns - 1 || vertex < columns) continue;
    const x = positions[vertex * 3]!;
    const y = positions[vertex * 3 + 1]!;
    if (Math.abs(x) > 0.3 * (x1 - x0) || Math.abs(y) > 0.3 * (y1 - y0))
      continue;
    if (top < 0 || positions[vertex * 3 + 2]! > positions[top * 3 + 2]!)
      top = vertex;
  }

  // Where the rest x and y directions point once folded: a rotation, maybe mirrored.
  const at = (vertex: number, k: number) => positions[vertex * 3 + k]!;
  const restX = (vertex: number) => sheet.rest[vertex * 2]!;
  const restY = (vertex: number) => sheet.rest[vertex * 2 + 1]!;
  const right = top + 1;
  const above = top - columns;
  const dx = restX(right) - restX(top);
  const dy = restY(above) - restY(top);
  const fx = [
    (at(right, 0) - at(top, 0)) / dx,
    (at(right, 1) - at(top, 1)) / dx,
  ];
  const fy = [
    (at(above, 0) - at(top, 0)) / dy,
    (at(above, 1) - at(top, 1)) / dy,
  ];
  // The map is orthonormal, so its inverse is its transpose.
  const toRest = (vx: number, vy: number): [number, number] => [
    fx[0]! * vx + fx[1]! * vy,
    fy[0]! * vx + fy[1]! * vy,
  ];
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const offset = toRest(cx - at(top, 0), cy - at(top, 1));
  return {
    face: normals[top * 3 + 2]! >= 0 ? 'front' : 'back',
    center: [restX(top) + offset[0], restY(top) + offset[1]],
    right: toRest(1, 0),
    up: toRest(0, 1),
    width: x1 - x0,
    height: y1 - y0,
  };
}
