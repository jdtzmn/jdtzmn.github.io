import { foldPoint, type FoldParams } from './fold';

export type SheetOptions = {
  width?: number;
  height?: number;
  /** Uniform cells across and down the sheet. */
  columns?: number;
  rows?: number;
  /** Lines (x = value) and (y = value) where creases will form; the grid is dense around them. */
  refineX?: readonly number[];
  refineY?: readonly number[];
  /** Half-width of each dense band and the spacing inside it. */
  band?: number;
  step?: number;
};

export type Sheet = {
  width: number;
  height: number;
  vertexCount: number;
  /** Rest positions in the XY plane, centred on the origin, two floats per vertex. */
  rest: Float32Array;
  /** UVs with v = 1 at the top edge, two floats per vertex. */
  uv: Float32Array;
  index: Uint32Array;
  /** Vertex indices along the row y = 0, left to right. */
  creaseRow: Uint32Array;
};

export type FoldedSheet = {
  positions: Float32Array;
  normals: Float32Array;
  /** 1 = unoccluded, lower values darken the concave (front) side near the crease. */
  ao: Float32Array;
};

/** Uniform samples over [-half, half] plus dense bands around each refinement line. */
function axisSamples(
  half: number,
  cells: number,
  refine: readonly number[],
  band: number,
  step: number,
): number[] {
  const samples: number[] = [];
  for (let i = 0; i <= cells; i++) samples.push(-half + (2 * half * i) / cells);
  const lines = refine.filter((line) => Math.abs(line) < half);
  const steps = Math.round(band / step);
  for (const line of lines)
    for (let k = -steps; k <= steps; k++) {
      const value = line + k * step;
      if (Math.abs(value) < half) samples.push(value);
    }
  samples.sort((a, b) => a - b);
  // Samples closer than step / 2 would make slivers; edges and crease lines win.
  const anchors = new Set([-half, half, ...lines]);
  const kept: number[] = [];
  for (const value of samples) {
    const last = kept[kept.length - 1];
    if (last === undefined || value - last > step / 2) kept.push(value);
    else if (anchors.has(value) && !anchors.has(last))
      kept[kept.length - 1] = value;
  }
  return kept;
}

export function buildSheet(options: SheetOptions = {}): Sheet {
  const {
    width = 2,
    height = 2,
    columns = 48,
    rows = 128,
    refineX = [],
    refineY = [0],
    band = 0.06,
    step = 0.002,
  } = options;
  const xs = axisSamples(width / 2, columns, refineX, band, step);
  // Row 0 is the top edge.
  const ys = axisSamples(height / 2, rows, refineY, band, step).toReversed();
  const columnCount = xs.length;
  const rowCount = ys.length;
  const vertexCount = rowCount * columnCount;

  const rest = new Float32Array(vertexCount * 2);
  const uv = new Float32Array(vertexCount * 2);
  for (let row = 0; row < rowCount; row++) {
    for (let column = 0; column < columnCount; column++) {
      const vertex = row * columnCount + column;
      const x = xs[column]!;
      const y = ys[row]!;
      rest[vertex * 2] = x;
      rest[vertex * 2 + 1] = y;
      uv[vertex * 2] = x / width + 0.5;
      uv[vertex * 2 + 1] = y / height + 0.5;
    }
  }

  const cellsAcross = columnCount - 1;
  const index = new Uint32Array((rowCount - 1) * cellsAcross * 6);
  let cursor = 0;
  for (let row = 0; row < rowCount - 1; row++) {
    for (let column = 0; column < cellsAcross; column++) {
      const a = row * columnCount + column;
      const b = a + 1;
      const c = a + columnCount;
      const d = c + 1;
      // Counter-clockwise seen from +Z so the front face points at the viewer.
      index.set([a, c, b, b, c, d], cursor);
      cursor += 6;
    }
  }

  const creaseIndex = ys.findIndex((y) => y === 0);
  const creaseRow = new Uint32Array(creaseIndex < 0 ? 0 : columnCount);
  for (let column = 0; column < creaseRow.length; column++)
    creaseRow[column] = creaseIndex * columnCount + column;

  return { width, height, vertexCount, rest, uv, index, creaseRow };
}

export function createFoldedSheet(sheet: Sheet): FoldedSheet {
  return {
    positions: new Float32Array(sheet.vertexCount * 3),
    normals: new Float32Array(sheet.vertexCount * 3),
    ao: new Float32Array(sheet.vertexCount).fill(1),
  };
}

const AO_STRENGTH = 0.38;
const AO_FALLOFF = 0.22;

/** Darkening of the concave side, strongest at the crease and when the fold is near right angles or closed. */
export function creaseOcclusion(
  distanceFromCrease: number,
  angle: number,
): number {
  const closure = Math.sin(Math.min(angle, Math.PI) / 2);
  return 1 - AO_STRENGTH * closure * Math.exp(-distanceFromCrease / AO_FALLOFF);
}

/** CPU reference evaluator; the renderer uploads this result, so shading and shadows share one source of truth. */
export function foldSheet(
  sheet: Sheet,
  params: FoldParams,
  out: FoldedSheet,
): FoldedSheet {
  for (let vertex = 0; vertex < sheet.vertexCount; vertex++) {
    const x = sheet.rest[vertex * 2] ?? 0;
    const y = sheet.rest[vertex * 2 + 1] ?? 0;
    const { position, normal } = foldPoint(x, y, params);
    out.positions.set(position, vertex * 3);
    out.normals.set(normal, vertex * 3);
    // Arc length is preserved, so the rest-space distance equals the distance along the paper.
    out.ao[vertex] = creaseOcclusion(Math.abs(y), params.angle);
  }
  return out;
}
