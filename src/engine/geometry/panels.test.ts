import { describe, expect, it } from 'vitest';
import { topPanel } from './panels';

describe('topPanel', () => {
  it('is the whole front before any fold', () => {
    const panel = topPanel(0.9, 2, 0, 0.008);
    expect(panel.face).toBe('front');
    expect(panel.center[0]).toBeCloseTo(0, 6);
    expect(panel.center[1]).toBeCloseTo(0, 6);
    expect(panel.right[0]).toBeCloseTo(1, 6);
    expect(panel.up[1]).toBeCloseTo(1, 6);
  });

  it('is the back of the lower half after the first fold, turned with the stack', () => {
    const panel = topPanel(0.9, 2, 1, 0.008);
    expect(panel.face).toBe('back');
    expect(panel.center[1]).toBeLessThan(-0.4);
    expect(panel.width).toBeCloseTo(1, 6);
    expect(panel.height).toBeCloseTo(0.9, 6);
    // Directions stay unit length whatever the fold sequence.
    expect(Math.hypot(...panel.right)).toBeCloseTo(1, 4);
    expect(Math.hypot(...panel.up)).toBeCloseTo(1, 4);
  });
});
