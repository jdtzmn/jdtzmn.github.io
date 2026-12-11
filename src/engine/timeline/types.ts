/** A sub-range of a stage's progress, both ends within [0, 1]. */
export type Track = { start: number; end: number };

export type Stage = {
  id: string;
  chapterId: string;
  startPose: string;
  endPose: string;
  foldTrack: Track;
  cameraTrack: Track;
  exposedRegion: string;
  /** Length of the transition in percent of the stable viewport height. */
  transitionVh: number;
};

/** Measured page geometry; recomputed on resize, font/image load and orientation change. */
export type Layout = {
  viewportHeight: number;
  /** scrollY at which each stage's transition begins, parallel to `stages`. */
  stageTops: readonly number[];
};

export type FrameState = {
  stageIndex: number;
  /** Progress through the whole transition, in [0, 1]. */
  progress: number;
  fold: number;
  camera: number;
};
