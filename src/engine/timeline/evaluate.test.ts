import { describe, expect, it } from 'vitest';
import { evaluate } from './evaluate';
import type { Layout, Stage } from './types';

const stage = (id: string): Stage => ({
  id,
  chapterId: id,
  startPose: 'flat',
  endPose: 'folded',
  foldTrack: { start: 0, end: 1 },
  cameraTrack: { start: 0.5, end: 1 },
  exposedRegion: 'flat',
  transitionVh: 100,
});

const stages = [stage('a'), stage('b')];
const layout: Layout = { viewportHeight: 800, stageTops: [0, 1000] };

describe('evaluate', () => {
  it('is deterministic for the same inputs', () => {
    expect(evaluate(400, layout, stages)).toEqual(
      evaluate(400, layout, stages),
    );
  });

  it('maps scroll position to progress within the current stage', () => {
    expect(evaluate(400, layout, stages)).toMatchObject({
      stageIndex: 0,
      progress: 0.5,
      fold: 0.5,
    });
  });

  it('clamps before the first stage and past the end of a transition', () => {
    expect(evaluate(-50, layout, stages).progress).toBe(0);
    expect(evaluate(900, layout, stages).progress).toBe(1);
  });

  it('selects the stage whose top has been passed', () => {
    expect(evaluate(1000, layout, stages).stageIndex).toBe(1);
  });
});
