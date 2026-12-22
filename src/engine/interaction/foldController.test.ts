import { describe, expect, it } from 'vitest';
import { bendEdge } from '../geometry/bend';
import { buildSheet } from '../geometry/sheet';
import {
  createStack,
  createStackFrame,
  evaluateStack,
} from '../geometry/stack';
import { createFoldController, DEFAULT_FOLD_TUNING } from './foldController';

const phoneSheet = () =>
  buildSheet({ width: 0.92, height: 2, columns: 12, rows: 32, refineX: [0] });

function run(controller: ReturnType<typeof createFoldController>): void {
  for (let i = 0; i < 1000 && controller.update(16); i++);
}

describe('createFoldController', () => {
  it('keeps the held edge exactly under the finger', () => {
    const stack = createStack(phoneSheet());
    const controller = createFoldController(stack);
    controller.press();
    for (const lift of [0.01, 0.1, 0.5, 1, 1.5, 1.99]) {
      controller.drag(lift);
      const live = controller.view().live!;
      const edge = live.crease - bendEdge(live).across;
      expect(edge).toBeCloseTo(stack.bounds.y0 + lift, 4);
    }
  });

  it('keeps the edge under the finger on screen under perspective', () => {
    const stack = createStack(phoneSheet());
    const distance = 11;
    const project = (y: number, z: number) => (y * distance) / (distance - z);
    const controller = createFoldController(
      stack,
      DEFAULT_FOLD_TUNING,
      () => project,
    );
    controller.press();
    for (const lift of [0.005, 0.05, 0.4, 1.2, 1.9]) {
      controller.drag(lift);
      const live = controller.view().live!;
      const edge = bendEdge(live);
      expect(project(live.crease - edge.across, edge.up)).toBeCloseTo(
        stack.bounds.y0 + lift,
        4,
      );
    }
  });

  it('lifts monotonically as the finger rises', () => {
    const controller = createFoldController(createStack(phoneSheet()));
    controller.press();
    let previous = -1;
    for (let i = 0; i <= 200; i++) {
      controller.drag((2 * i) / 200);
      const { angle } = controller.view().live!;
      expect(angle).toBeGreaterThanOrEqual(previous - 1e-9);
      previous = angle;
    }
  });

  it('lets a short, slow drag fall back flat without folding', () => {
    const controller = createFoldController(createStack(phoneSheet()));
    controller.press();
    controller.drag(0.3);
    controller.release(0);
    run(controller);
    expect(controller.view().phase).toBe('idle');
    expect(controller.view().live).toBeNull();
    expect(controller.folds).toBe(0);
  });

  it('completes a long drag or a flick, then turns the stack for the next fold', () => {
    for (const [lift, velocity] of [
      [1.2, 0],
      [0.15, 3],
    ] as const) {
      const stack = createStack(phoneSheet());
      const controller = createFoldController(stack);
      controller.press();
      controller.drag(lift);
      controller.release(velocity);
      run(controller);
      expect(controller.folds).toBe(1);
      const view = controller.view();
      expect(view.phase).toBe('idle');
      expect(view.placement.angle).toBe(0);
      expect(view.springback).toBeCloseTo(DEFAULT_FOLD_TUNING.springback);
      // Folded in half and turned a quarter: 1 wide, 0.92 tall, centred.
      expect(stack.bounds.x1 - stack.bounds.x0).toBeCloseTo(1, 6);
      expect(stack.bounds.y1 - stack.bounds.y0).toBeCloseTo(0.92, 6);
      expect(stack.bounds.x0 + stack.bounds.x1).toBeCloseTo(0, 6);
    }
  });

  it('keeps every folded layer inside the new outline and above the desk', () => {
    const stack = createStack(phoneSheet());
    const controller = createFoldController(stack);
    for (let fold = 0; fold < 2; fold++) {
      controller.fold();
      run(controller);
    }
    const frame = evaluateStack(stack, null, 0, createStackFrame(stack.sheet));
    const { x0, y0, x1, y1 } = stack.bounds;
    // The rounded fold edges bulge past the outline by at most the bend radius.
    const tolerance = stack.thickness;
    for (let vertex = 0; vertex < stack.sheet.vertexCount; vertex++) {
      const [x, y, z] = frame.positions.slice(vertex * 3, vertex * 3 + 3);
      expect(x).toBeGreaterThanOrEqual(x0 - tolerance);
      expect(x).toBeLessThanOrEqual(x1 + tolerance);
      expect(y).toBeGreaterThanOrEqual(y0 - tolerance);
      expect(y).toBeLessThanOrEqual(y1 + tolerance);
      expect(z).toBeGreaterThanOrEqual(-1e-6);
      expect(z).toBeLessThanOrEqual(stack.thickness + 1e-4);
    }
  });

  it('presses the previous fold flat as the next one starts', () => {
    const controller = createFoldController(createStack(phoneSheet()));
    controller.fold();
    run(controller);
    controller.press();
    controller.drag(0.5);
    expect(controller.view().springback).toBe(0);
  });
});
