import { Pane } from 'tweakpane';
import { topPanel } from '../engine/geometry/panels';
import { buildSheet } from '../engine/geometry/sheet';
import {
  createStack,
  createStackFrame,
  evaluateStack,
  type Stack,
  type StackFrame,
} from '../engine/geometry/stack';
import {
  createFoldController,
  DEFAULT_FOLD_TUNING,
  type FoldController,
  type FoldView,
  type Projection,
} from '../engine/interaction/foldController';
import { createLeanScene, type ShadowSource } from '../engine/render/leanScene';
import { printSheetFace, type FaceText } from '../engine/render/paperTexture';
import {
  DEFAULT_DEBUG,
  DEFAULT_LOOK,
  HIGH_QUALITY,
  MOBILE_QUALITY,
} from '../engine/render/settings';

// Placeholder copy, one page per fold: each is printed where it lands face up.
const PAGES: FaceText[] = [
  {
    heading: 'Jacob',
    body: [
      'PLACEHOLDER introduction.',
      'Replace with real copy and a one-sentence philosophy.',
    ],
    headingY: 0.2,
  },
  {
    heading: 'Projects',
    body: ['PLACEHOLDER chapter.', 'Revealed by the first fold.'],
    headingY: 0.2,
  },
  {
    heading: 'Writing',
    body: ['PLACEHOLDER chapter.', 'Revealed by the second fold.'],
    headingY: 0.2,
  },
  {
    heading: 'Contact',
    body: ['PLACEHOLDER chapter.', 'Revealed by the third fold.'],
    headingY: 0.2,
  },
];

const canvas = document.querySelector<HTMLCanvasElement>('#stage');
if (canvas === null) throw new Error('lab markup is missing');
const stage: HTMLCanvasElement = canvas;

// Context-creation settings can be overridden from the URL for A/B tests on a device,
// e.g. /lab?aa=0&dpr=2.
const coarse = window.matchMedia('(pointer: coarse)').matches;
const params = new URLSearchParams(window.location.search);
const baseQuality = coarse ? MOBILE_QUALITY : HIGH_QUALITY;
const maxPixelRatio = Number(params.get('dpr')) || baseQuality.maxPixelRatio;
// At 3x MSAA is skipped: edges are already finer than the eye resolves.
const defaultAntialias = Math.min(window.devicePixelRatio, maxPixelRatio) < 2.5;
const quality = {
  ...baseQuality,
  antialias: params.has('aa') ? params.get('aa') !== '0' : defaultAntialias,
  maxPixelRatio,
};
const scene = createLeanScene(stage, quality);
const tuning = { ...DEFAULT_FOLD_TUNING };

const state = {
  ...DEFAULT_LOOK,
  ...DEFAULT_DEBUG,
  fov: 10,
  phase: 'idle',
  folds: 0,
  progress: 0,
  vertices: 0,
  fps: 0,
  continuous: false,
  shadows: true,
  antialias: quality.antialias,
  devicePixelRatio: window.devicePixelRatio,
  renderPixelRatio: 0,
  buffer: '',
};

const IDENTITY = { angle: 0, x: 0, y: 0 };
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

let width = 1;
let height = 1;
let stack: Stack;
let controller: FoldController;
let frame: StackFrame;
let sheetAspect = 0;

/** Perspective of the resting camera, which looks straight down at the stack. */
function projection(): Projection {
  const { rect, margin } = controller.view().framing;
  const centre = (rect.y0 + rect.y1) / 2;
  const fov = (state.fov * Math.PI) / 180;
  const distance = halfHeightFor(rect, margin) / Math.tan(fov / 2);
  return (y, z) => centre + ((y - centre) * distance) / (distance - z);
}

function halfHeightFor(rect: FoldView['framing']['rect'], margin: number) {
  const aspect = width / height;
  return (
    Math.max((rect.y1 - rect.y0) / 2, (rect.x1 - rect.x0) / 2 / aspect) * margin
  );
}

/** A fresh sheet exactly the shape of the screen, so it reads as the page itself. */
function buildPaper(aspect: number): void {
  sheetAspect = aspect;
  const sheetWidth = 2 * aspect;
  const sheetHeight = 2;
  const sheet = buildSheet({
    width: sheetWidth,
    height: sheetHeight,
    columns: 48,
    rows: 128,
    refineX: [0],
    refineY: [0],
  });
  const printed = PAGES.map((text, folds) => ({
    panel: topPanel(sheetWidth, sheetHeight, folds, tuning.creaseRadius),
    text,
  }));
  const face = (side: 'front' | 'back', seed: number) =>
    printSheetFace(
      sheetWidth,
      sheetHeight,
      quality.textureSize,
      seed,
      printed.filter(({ panel }) => panel.face === side),
    );
  scene.setSheet(sheet, face('front', 11), face('back', 23));
  stack = createStack(sheet);
  controller = createFoldController(stack, tuning, projection);
  frame = createStackFrame(sheet);
  state.vertices = sheet.vertexCount;
}

/** The fold whose shadow matters most: the live one, or the previous one springing back. */
function shadowSource(view: FoldView): ShadowSource | null {
  const { previous } = stack;
  if (view.live !== null && view.live.angle >= view.springback)
    return {
      bend: view.live,
      x0: stack.bounds.x0,
      x1: stack.bounds.x1,
      placement: IDENTITY,
    };
  if (previous !== null && view.springback > 0)
    return {
      bend: { ...previous.bend, angle: Math.PI - view.springback },
      x0: previous.bounds.x0,
      x1: previous.bounds.x1,
      placement: previous.placement,
    };
  return null;
}

let lastFrame = 0;

function draw(time: number): void {
  pending = false;
  const dt = lastFrame > 0 ? Math.min(time - lastFrame, 50) : 16;
  if (lastFrame > 0 && time - lastFrame < 250)
    state.fps = lerp(state.fps, 1000 / (time - lastFrame), 0.1);
  lastFrame = time;

  const animating = controller.update(dt);
  const view = controller.view();
  evaluateStack(stack, view.live, view.springback, frame);
  scene.setStack(frame);
  scene.setPlacement(view.placement);
  scene.setOutline(
    stack.bounds,
    view.live?.crease ?? stack.bounds.y0,
    Math.min(1, (view.live?.angle ?? 0) / 0.12),
  );
  scene.setShadowSource(shadowSource(view));

  const { rect, margin } = view.framing;
  scene.setView({
    centerX: (rect.x0 + rect.x1) / 2,
    centerY: (rect.y0 + rect.y1) / 2,
    halfHeight: halfHeightFor(rect, margin),
    fov: (state.fov * Math.PI) / 180,
  });
  scene.setLook(state);
  scene.setDebug(state);
  scene.setShadows(state.shadows);
  scene.render();

  state.phase = view.phase;
  state.folds = stack.folds;
  state.progress = view.progress;
  // Keep drawing through animations, then stop until the next input.
  if (animating || state.continuous) requestDraw();
  else lastFrame = 0;
}

// Input only requests a frame; at most one render per display refresh.
let pending = false;
function requestDraw(): void {
  if (pending) return;
  pending = true;
  requestAnimationFrame(draw);
}

function resize(): void {
  width = stage.clientWidth;
  height = stage.clientHeight;
  const aspect = width / height;
  if (Math.abs(aspect - sheetAspect) > 0.01) buildPaper(aspect);
  state.devicePixelRatio = window.devicePixelRatio;
  state.renderPixelRatio = scene.resize(width, height, window.devicePixelRatio);
  state.buffer = `${stage.width}×${stage.height}`;
  requestDraw();
}

// Drag: the far edge follows the finger's upward travel exactly; release velocity is
// measured over the last 80 ms so a flick completes the fold.
type Sample = { time: number; lift: number };
let drag: {
  pointer: number;
  startY: number;
  base: number;
  samples: Sample[];
} | null = null;

function velocity(samples: Sample[]): number {
  const last = samples[samples.length - 1];
  const first = samples.find((sample) => last!.time - sample.time <= 80);
  if (last === undefined || first === undefined || last.time === first.time)
    return 0;
  return ((last.lift - first.lift) * 1000) / (last.time - first.time);
}

function remember(samples: Sample[], time: number, lift: number): void {
  samples.push({ time, lift });
  while (samples.length > 2 && time - samples[0]!.time > 160) samples.shift();
}

stage.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || drag !== null) return;
  const base = controller.press();
  if (base === null) return;
  stage.setPointerCapture(event.pointerId);
  drag = {
    pointer: event.pointerId,
    startY: event.clientY,
    base,
    samples: [{ time: event.timeStamp, lift: base }],
  };
  requestDraw();
});

stage.addEventListener('pointermove', (event) => {
  if (drag === null || event.pointerId !== drag.pointer) return;
  const lift =
    drag.base + (drag.startY - event.clientY) * scene.unitsPerPixel(height);
  controller.drag(lift);
  remember(drag.samples, event.timeStamp, lift);
  requestDraw();
});

function endDrag(event: PointerEvent): void {
  if (drag === null || event.pointerId !== drag.pointer) return;
  controller.release(
    event.type === 'pointercancel' ? 0 : velocity(drag.samples),
  );
  drag = null;
  requestDraw();
}
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);

// Wheel and trackpad: scrolling down drags the edge up; a pause lets go. Momentum
// scrolling after a fold is ignored until the wheel has been still for a moment.
let wheel: { lift: number; samples: Sample[]; timer: number } | null = null;
let wheelBlocked = false;
let wheelGap = 0;

function blockWheel(): void {
  wheelBlocked = true;
  window.clearTimeout(wheelGap);
  wheelGap = window.setTimeout(() => (wheelBlocked = false), 250);
}

window.addEventListener(
  'wheel',
  (event) => {
    if ((event.target as Element).closest('.tp-dfwv') !== null) return;
    event.preventDefault();
    if (wheelBlocked || drag !== null) return blockWheel();
    const scale =
      event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
    if (wheel === null) {
      const base = controller.press();
      if (base === null) return blockWheel();
      wheel = { lift: base, samples: [], timer: 0 };
    }
    const current = wheel;
    current.lift += event.deltaY * scale * scene.unitsPerPixel(height);
    current.lift = Math.max(current.lift, 0);
    controller.drag(current.lift);
    remember(current.samples, event.timeStamp, current.lift);
    window.clearTimeout(current.timer);
    current.timer = window.setTimeout(() => {
      controller.release(velocity(current.samples));
      wheel = null;
      blockWheel();
      requestDraw();
    }, 140);
    requestDraw();
  },
  { passive: false },
);

window.addEventListener('keydown', (event) => {
  if ((event.target as Element).closest('input, textarea, select') !== null)
    return;
  if (
    [' ', 'ArrowDown', 'ArrowRight', 'PageDown', 'Enter'].includes(event.key)
  ) {
    event.preventDefault();
    if (controller.fold()) requestDraw();
  } else if (event.key === 'r') {
    buildPaper(width / height);
    requestDraw();
  }
});

// Monitors (readonly bindings) poll on their own, so drawing never touches the pane's DOM.
const pane = new Pane({ title: 'Fold lab', expanded: !coarse });
pane.addButton({ title: 'Fold (space)' }).on('click', () => {
  if (controller.fold()) requestDraw();
});
pane.addButton({ title: 'Reset (r)' }).on('click', () => {
  buildPaper(width / height);
  requestDraw();
});
pane.addBinding(state, 'phase', { readonly: true });
pane.addBinding(state, 'folds', {
  readonly: true,
  format: (v) => v.toFixed(0),
});
pane.addBinding(state, 'progress', { readonly: true });

const fold = pane.addFolder({ title: 'Gesture', expanded: false });
fold.addBinding(tuning, 'openRadius', { min: 0.05, max: 1.5, step: 0.01 });
fold.addBinding(tuning, 'loopRadius', { min: 0.02, max: 0.6, step: 0.005 });
fold.addBinding(tuning, 'curl', { min: 0, max: 0.9, step: 0.01 });
fold.addBinding(tuning, 'creaseRadius', { min: 0.001, max: 0.05, step: 0.001 });
fold.addBinding(tuning, 'springback', { min: 0, max: 0.6, step: 0.005 });
fold.addBinding(tuning, 'commitAt', { min: 0.05, max: 0.95, step: 0.01 });
fold.addBinding(tuning, 'flickSpeed', { min: 0.2, max: 6, step: 0.05 });
fold.addBinding(tuning, 'margin', { min: 1, max: 2, step: 0.01 });
fold.addBinding(tuning, 'pressMs', { min: 100, max: 1500, step: 10 });
fold.addBinding(tuning, 'settleMs', { min: 50, max: 1500, step: 10 });
fold.addBinding(tuning, 'pauseMs', { min: 0, max: 1500, step: 10 });
fold.addBinding(tuning, 'turnMs', { min: 100, max: 2000, step: 10 });
fold.addBinding(tuning, 'cancelMs', { min: 100, max: 1500, step: 10 });

const look = pane.addFolder({ title: 'Look', expanded: false });
look.addBinding(state, 'lightElevation', {
  min: 0.3,
  max: Math.PI / 2,
  step: 0.005,
});
look.addBinding(state, 'lightAzimuth', {
  min: -Math.PI,
  max: Math.PI,
  step: 0.01,
});
look.addBinding(state, 'keyIntensity', { min: 0, max: 6, step: 0.05 });
look.addBinding(state, 'fillIntensity', { min: 0, max: 4, step: 0.05 });
look.addBinding(state, 'translucency', { min: 0, max: 1, step: 0.01 });
look.addBinding(state, 'showThrough', { min: 0, max: 0.3, step: 0.005 });
look.addBinding(state, 'bump', { label: 'tooth', min: 0, max: 1, step: 0.01 });
look.addBinding(state, 'edge', { min: 0, max: 0.4, step: 0.005 });
look.addBinding(state, 'roughness', { min: 0.3, max: 1, step: 0.01 });
look.addBinding(state, 'shadowSoftness', { min: 0, max: 16, step: 0.25 });
look.addBinding(state, 'shadowStrength', { min: 0, max: 1, step: 0.01 });
look.addBinding(state, 'fov', {
  label: 'fov (deg)',
  min: 2,
  max: 60,
  step: 0.5,
});

const debug = pane.addFolder({ title: 'Debug', expanded: false });
debug.addBinding(state, 'wireframe');
debug.addBinding(state, 'view', {
  options: { both: 'both', front: 'front', back: 'back' },
});
debug.addBinding(state, 'vertices', { readonly: true });
debug.addBinding(state, 'continuous', { label: 'render every frame' });
debug.addBinding(state, 'fps', {
  readonly: true,
  format: (v: number) => v.toFixed(0),
});
debug.addBinding(state, 'shadows');
debug.addBinding(state, 'antialias', {
  label: 'antialias (?aa=)',
  readonly: true,
});
debug.addBinding(state, 'devicePixelRatio', {
  label: 'device ratio',
  readonly: true,
});
debug.addBinding(state, 'renderPixelRatio', {
  label: 'render ratio',
  readonly: true,
});
debug.addBinding(state, 'buffer', { readonly: true });

pane.on('change', requestDraw);
new ResizeObserver(resize).observe(stage);
