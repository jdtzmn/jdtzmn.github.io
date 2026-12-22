import { bendEdge, type Bend } from '../geometry/bend';
import {
  commitFold,
  middleCrease,
  pressedFold,
  type Placement,
  type Rect,
  type Stack,
} from '../geometry/stack';

export type FoldTuning = {
  /** Bend radius as the edge first lifts off the desk: a broad, soft peel. */
  openRadius: number;
  /** Bend radius of the loose loop while the flap is carried over. */
  loopRadius: number;
  /** Bow along the held flap, strongest while it stands upright. */
  curl: number;
  /** Radius of a pressed crease, added to the stack's thickness. */
  creaseRadius: number;
  /** How far a finished fold springs back open, in radians. */
  springback: number;
  /** Share of the fold past which letting go completes it. */
  commitAt: number;
  /** Upward edge speed, in sheet units per second, that completes a flick. */
  flickSpeed: number;
  /** Framing margin around the folded stack; 1 fits it exactly. */
  margin: number;
  pressMs: number;
  settleMs: number;
  pauseMs: number;
  turnMs: number;
  cancelMs: number;
  autoMs: number;
};

export const DEFAULT_FOLD_TUNING: FoldTuning = {
  openRadius: 0.5,
  loopRadius: 0.14,
  curl: 0.3,
  creaseRadius: 0.0015,
  springback: 0.1,
  commitAt: 0.35,
  flickSpeed: 1.2,
  margin: 1.25,
  pressMs: 420,
  settleMs: 450,
  pauseMs: 140,
  turnMs: 700,
  cancelMs: 340,
  autoMs: 650,
};

type Phase =
  | { kind: 'idle' }
  | { kind: 'holding'; lift: number }
  | { kind: 'auto'; elapsed: number }
  | { kind: 'completing'; from: Bend; elapsed: number; duration: number }
  | { kind: 'cancelling'; from: Bend; elapsed: number }
  | { kind: 'settling'; elapsed: number }
  | { kind: 'turning'; placement: Placement; from: Framing; elapsed: number };

export type Framing = { rect: Rect; margin: number };

/**
 * Desk y that appears on screen where the point (y, z) of the stack frame does. A
 * lifted edge comes toward a perspective camera and drifts outward on screen.
 */
export type Projection = (y: number, z: number) => number;

const flat: Projection = (y) => y;

/** Where the far edge appears on screen, as a desk y. */
function edgeY(bend: Bend, projection: Projection = flat): number {
  const edge = bendEdge(bend);
  return projection(bend.crease - edge.across, edge.up);
}

function progressOf(bend: Bend | null): number {
  return bend === null ? 0 : bend.angle / Math.PI;
}

export type FoldView = {
  /** The fold in progress, in the stack frame. */
  live: Bend | null;
  /** Opening of the previous, committed fold. */
  springback: number;
  /** Where the stack frame sits on the desk. */
  placement: Placement;
  /** Desk rectangle the camera should frame, in desk coordinates. */
  framing: Framing;
  phase: Phase['kind'];
  /** Completion of the fold in progress, in [0, 1]. */
  progress: number;
};

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;
const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const easeInOutSine = (t: number): number => (1 - Math.cos(Math.PI * t)) / 2;
const smooth = (t: number): number => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

const IDENTITY: Placement = { angle: 0, x: 0, y: 0 };

function lerpRect(a: Rect, b: Rect, t: number): Rect {
  return {
    x0: lerp(a.x0, b.x0, t),
    y0: lerp(a.y0, b.y0, t),
    x1: lerp(a.x1, b.x1, t),
    y1: lerp(a.y1, b.y1, t),
  };
}

/**
 * Turns an upward drag into folds. While held, the flap's far edge stays exactly
 * where the finger has moved it; letting go either finishes the fold (pressing the
 * crease, springing back a little, then turning the stack for the next fold) or lets
 * the flap fall back flat.
 */
export function createFoldController(
  stack: Stack,
  tuning: FoldTuning = DEFAULT_FOLD_TUNING,
  project: () => Projection = () => flat,
) {
  let phase: Phase = { kind: 'idle' };
  let framing: Framing = { rect: { ...stack.bounds }, margin: 1 };
  let previousOpen = 0;
  let live: Bend | null = null;

  const travel = (): number => stack.bounds.y1 - stack.bounds.y0;

  /** The loop sits above the middle so that, carried right over, the edge reaches the top. */
  function heldBend(angle: number): Bend {
    const crease = middleCrease(stack) + (Math.PI * tuning.loopRadius) / 2;
    return {
      crease,
      radius: lerp(
        tuning.openRadius,
        tuning.loopRadius,
        smooth(angle / Math.PI),
      ),
      angle,
      curl: tuning.curl * Math.sin(angle),
      length: crease - stack.bounds.y0,
    };
  }

  /**
   * Bend whose far edge appears `lift` above where it lay, so it stays under the
   * finger. Under perspective the edge first dips outward as it rises toward the
   * camera, so the search starts past that dip: the edge is picked up, then carried.
   */
  function bendForLift(lift: number): Bend {
    if (lift <= 0) return heldBend(0);
    const projection = project();
    const target = projection(stack.bounds.y0, 0) + lift;
    const SAMPLES = 64;
    const at = (i: number) => (Math.PI * i) / SAMPLES;
    let lowest = 0;
    let lowestY = Infinity;
    for (let i = 0; i <= SAMPLES; i++) {
      const y = edgeY(heldBend(at(i)), projection);
      if (y < lowestY) [lowest, lowestY] = [i, y];
    }
    let high = SAMPLES;
    for (let i = lowest; i <= SAMPLES; i++)
      if (edgeY(heldBend(at(i)), projection) >= target) {
        high = i;
        break;
      }
    if (edgeY(heldBend(at(high)), projection) < target)
      return heldBend(Math.PI);
    let lo = at(Math.max(high - 1, lowest));
    let hi = at(high);
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (edgeY(heldBend(mid), projection) < target) lo = mid;
      else hi = mid;
    }
    return heldBend((lo + hi) / 2);
  }

  const pressedBend = (): Bend => pressedFold(stack, tuning.creaseRadius);

  function complete(from: Bend): void {
    const remaining = 1 - from.angle / Math.PI;
    phase = {
      kind: 'completing',
      from,
      elapsed: 0,
      duration: tuning.pressMs * (0.6 + 0.4 * remaining),
    };
  }

  function hold(lift: number): void {
    phase = { kind: 'holding', lift };
    live = bendForLift(lift);
    // Pressing the stack for the next fold flattens the previous one.
    previousOpen = Math.min(
      previousOpen,
      tuning.springback * (1 - smooth(lift / (0.12 * travel()))),
    );
  }

  return {
    /** Starts a drag. Returns the lift the drag continues from, so a falling flap can be caught. */
    press(): number | null {
      if (phase.kind === 'idle') {
        hold(0);
        return 0;
      }
      if (phase.kind === 'cancelling' && live !== null) {
        const lift = edgeY(live) - stack.bounds.y0;
        hold(lift);
        return lift;
      }
      return null;
    },

    /** Moves the held edge to `lift` sheet units above where it lay. */
    drag(lift: number): void {
      if (phase.kind !== 'holding') return;
      hold(Math.min(Math.max(lift, 0), travel()));
    },

    /** Ends a drag; `velocity` is the edge's upward speed in sheet units per second. */
    release(velocity: number): void {
      if (phase.kind !== 'holding' || live === null) return;
      const progress = phase.lift / travel();
      if (progress <= 0) {
        phase = { kind: 'idle' };
        live = null;
      } else if (
        progress >= tuning.commitAt ||
        (velocity >= tuning.flickSpeed && progress > 0.02)
      )
        complete(live);
      else phase = { kind: 'cancelling', from: live, elapsed: 0 };
    },

    /** Folds without a gesture, for keyboard and other non-pointer input. */
    fold(): boolean {
      if (phase.kind !== 'idle') return false;
      phase = { kind: 'auto', elapsed: 0 };
      return true;
    },

    /** Advances animations; returns true while anything is still moving. */
    update(dt: number): boolean {
      switch (phase.kind) {
        case 'idle':
        case 'holding':
          return false;
        case 'auto': {
          phase.elapsed += dt;
          const t = clamp01(phase.elapsed / tuning.autoMs);
          const lift = easeInOutSine(t) * travel();
          live = bendForLift(lift);
          previousOpen = Math.min(
            previousOpen,
            tuning.springback * (1 - smooth(lift / (0.12 * travel()))),
          );
          if (t >= 1) complete(live);
          return true;
        }
        case 'completing': {
          phase.elapsed += dt;
          const t = clamp01(phase.elapsed / phase.duration);
          const { from } = phase;
          const to = pressedBend();
          const press = easeInOutCubic(t);
          const crease = lerp(from.crease, to.crease, press);
          live = {
            crease,
            radius: lerp(from.radius, to.radius, press),
            angle: lerp(from.angle, Math.PI, easeOutCubic(t)),
            curl: lerp(from.curl, 0, easeOutCubic(t)),
            length: crease - stack.bounds.y0,
          };
          if (t >= 1) phase = { kind: 'settling', elapsed: 0 };
          return true;
        }
        case 'cancelling': {
          phase.elapsed += dt;
          const t = clamp01(phase.elapsed / tuning.cancelMs);
          // Released, the flap falls back: slow to leave, quick to land.
          live = { ...phase.from, angle: phase.from.angle * (1 - t * t) };
          live.curl = tuning.curl * Math.sin(live.angle);
          if (t >= 1) {
            phase = { kind: 'idle' };
            live = null;
          }
          return true;
        }
        case 'settling': {
          phase.elapsed += dt;
          const t = clamp01(phase.elapsed / tuning.settleMs);
          const pressed = pressedBend();
          live = {
            ...pressed,
            angle: Math.PI - tuning.springback * easeOutCubic(t),
          };
          if (phase.elapsed >= tuning.settleMs + tuning.pauseMs) {
            const from: Framing = {
              rect: {
                x0: stack.bounds.x0,
                y0: pressed.crease,
                x1: stack.bounds.x1,
                y1: stack.bounds.y1,
              },
              margin: framing.margin,
            };
            const placement = commitFold(stack, pressed);
            previousOpen = tuning.springback;
            live = null;
            phase = { kind: 'turning', placement, from, elapsed: 0 };
          }
          return true;
        }
        case 'turning': {
          phase.elapsed += dt;
          const t = clamp01(phase.elapsed / tuning.turnMs);
          if (t >= 1) {
            framing = { rect: { ...stack.bounds }, margin: tuning.margin };
            phase = { kind: 'idle' };
            return true;
          }
          return true;
        }
      }
    },

    view(): FoldView {
      let placement = IDENTITY;
      let view = framing;
      if (phase.kind === 'turning') {
        const e = easeInOutCubic(clamp01(phase.elapsed / tuning.turnMs));
        const { angle, x, y } = phase.placement;
        // Start where the committed fold lay (the inverse placement), end in place.
        const c = Math.cos(-angle);
        const s = Math.sin(-angle);
        placement = {
          angle: -angle * (1 - e),
          x: -(c * x - s * y) * (1 - e),
          y: -(s * x + c * y) * (1 - e),
        };
        // The old frame is the desk until the turn starts, so both outlines are desk rectangles.
        view = {
          rect: lerpRect(phase.from.rect, stack.bounds, e),
          margin: lerp(phase.from.margin, tuning.margin, e),
        };
      }
      return {
        live,
        springback: previousOpen,
        placement,
        framing: view,
        phase: phase.kind,
        progress: progressOf(live),
      };
    },

    get folds(): number {
      return stack.folds;
    },
  };
}

export type FoldController = ReturnType<typeof createFoldController>;
