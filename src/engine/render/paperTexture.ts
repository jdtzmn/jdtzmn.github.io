import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import type { Panel } from '../geometry/panels';

export type FaceText = {
  /** Headline and body copy; placeholder text only until real content is supplied. */
  heading: string;
  body: string[];
  /** Canvas y of the headline baseline as a fraction of the canvas height. */
  headingY: number;
  /** Left margin as a fraction of the canvas width. */
  marginX?: number;
};

const INK = '#1d1d1f';
const SANS =
  'system-ui, -apple-system, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';
const PAPER = '#fbfbfa';

// Deterministic so the paper looks identical on every load and in every test.
function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(
  width: number,
  height = width,
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('2D canvas is unavailable');
  return [canvas, context];
}

function paintFibres(
  context: CanvasRenderingContext2D,
  size: number,
  random: () => number,
  count: number,
  alpha: number,
  light: boolean,
): void {
  context.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const x = random() * size;
    const y = random() * size;
    const length = 8 + random() * 44;
    const angle = random() * Math.PI * 2;
    const bend = (random() - 0.5) * 18;
    context.strokeStyle = light
      ? `rgba(255,252,242,${alpha * (0.5 + random())})`
      : `rgba(120,98,70,${alpha * (0.5 + random())})`;
    context.lineWidth = 0.6 + random() * 1.1;
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(
      x + Math.cos(angle) * length * 0.5 + bend,
      y + Math.sin(angle) * length * 0.5 - bend,
      x + Math.cos(angle) * length,
      y + Math.sin(angle) * length,
    );
    context.stroke();
  }
}

function paintGrain(
  context: CanvasRenderingContext2D,
  size: number,
  random: () => number,
  amount: number,
  height = size,
): void {
  const image = context.getImageData(0, 0, size, height);
  for (let i = 0; i < image.data.length; i += 4) {
    const noise = (random() + random() - 1) * amount;
    image.data[i] = Math.min(255, Math.max(0, (image.data[i] ?? 0) + noise));
    image.data[i + 1] = Math.min(
      255,
      Math.max(0, (image.data[i + 1] ?? 0) + noise),
    );
    image.data[i + 2] = Math.min(
      255,
      Math.max(0, (image.data[i + 2] ?? 0) + noise * 0.9),
    );
  }
  context.putImageData(image, 0, 0);
}

function paintText(
  context: CanvasRenderingContext2D,
  size: number,
  text: FaceText,
): void {
  const marginX = (text.marginX ?? 0.1) * size;
  context.fillStyle = INK;
  context.textBaseline = 'alphabetic';
  // Tight tracking on the display size, as modern grotesques are set.
  context.letterSpacing = `${-size * 0.004}px`;
  context.font = `600 ${size * 0.095}px ${SANS}`;
  context.fillText(text.heading, marginX, text.headingY * size);

  context.letterSpacing = '0px';
  context.font = `400 ${size * 0.019}px ${SANS}`;
  context.fillStyle = '#6e6e73';
  text.body.forEach((line, index) => {
    context.fillText(
      line,
      marginX,
      (text.headingY + 0.065 + index * 0.034) * size,
    );
  });
}

/** Bright white sheet with a fine grain; text is printed on top. */
export function createPaperFace(
  size: number,
  seed: number,
  text: FaceText,
  flipY: boolean,
): CanvasTexture {
  const random = mulberry32(seed);
  const [canvas, context] = makeCanvas(size);

  context.fillStyle = PAPER;
  context.fillRect(0, 0, size, size);
  // Only a fine, neutral tooth: enough to read as paper up close, invisible at arm's length.
  paintGrain(context, size, random, 3);
  paintText(context, size, text);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  texture.flipY = flipY;
  return texture;
}

/** Tileable relief for the fibres, used as a bump map so light rakes across the surface. */
export function createPaperRelief(size: number, seed: number): CanvasTexture {
  const random = mulberry32(seed);
  const [canvas, context] = makeCanvas(size);
  context.fillStyle = '#808080';
  context.fillRect(0, 0, size, size);
  paintFibres(context, size, random, 2600, 0.5, false);
  paintFibres(context, size, random, 2600, 0.5, true);
  paintGrain(context, size, random, 38);

  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.anisotropy = 8;
  return texture;
}

export type PrintedPanel = { panel: Panel; text: FaceText };

/**
 * One face of a `width` x `height` sheet, `longSide` pixels along its longer side. Each
 * panel's text is printed where that panel lands face up after its folds, turned so it
 * reads upright on screen. Text size is the same on every panel.
 */
export function printSheetFace(
  width: number,
  height: number,
  longSide: number,
  seed: number,
  panels: readonly PrintedPanel[],
): CanvasTexture {
  const scale = longSide / Math.max(width, height);
  const canvasWidth = Math.round(width * scale);
  const canvasHeight = Math.round(height * scale);
  const random = mulberry32(seed);
  const [canvas, context] = makeCanvas(canvasWidth, canvasHeight);

  context.fillStyle = PAPER;
  context.fillRect(0, 0, canvasWidth, canvasHeight);
  paintGrain(context, canvasWidth, random, 3, canvasHeight);

  const unit = Math.min(width, height) * scale;
  for (const { panel, text } of panels) {
    const { center, right, up } = panel;
    // Panel's top-left corner as seen, in rest coordinates.
    const left =
      center[0] - (panel.width / 2) * right[0] + (panel.height / 2) * up[0];
    const top =
      center[1] - (panel.width / 2) * right[1] + (panel.height / 2) * up[1];
    // Rest (x, y) maps to canvas (scale x + w/2, h/2 - scale y); text space is pixels, y down.
    context.setTransform(
      right[0],
      -right[1],
      -up[0],
      up[1],
      scale * left + canvasWidth / 2,
      canvasHeight / 2 - scale * top,
    );
    paintText(context, unit, text);
  }
  context.setTransform(1, 0, 0, 1, 0, 0);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
