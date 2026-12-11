import type { FrameState, Layout, Stage, Track } from './types';

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

const trackProgress = (track: Track, progress: number): number =>
  track.end <= track.start
    ? progress >= track.end
      ? 1
      : 0
    : clamp01((progress - track.start) / (track.end - track.start));

/**
 * Pure and absolute: the result depends only on the arguments, never on a
 * previous frame, so reverse scrolling, jumps and deep links all evaluate directly.
 */
export function evaluate(
  scrollY: number,
  layout: Layout,
  stages: readonly Stage[],
): FrameState {
  let stageIndex = 0;
  for (let i = 0; i < stages.length; i++) {
    const top = layout.stageTops[i];
    if (top !== undefined && scrollY >= top) stageIndex = i;
  }

  const stage = stages[stageIndex];
  const top = layout.stageTops[stageIndex];
  if (stage === undefined || top === undefined) {
    return { stageIndex: 0, progress: 0, fold: 0, camera: 0 };
  }

  const height = (stage.transitionVh / 100) * layout.viewportHeight;
  const progress = height > 0 ? clamp01((scrollY - top) / height) : 1;
  return {
    stageIndex,
    progress,
    fold: trackProgress(stage.foldTrack, progress),
    camera: trackProgress(stage.cameraTrack, progress),
  };
}
