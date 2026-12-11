import { Pane } from 'tweakpane';
import { evaluate } from '../engine/timeline/evaluate';
import type { Layout, Stage } from '../engine/timeline/types';

const stages: Stage[] = [
  {
    id: 'first-fold',
    chapterId: 'intro',
    startPose: 'flat',
    endPose: 'folded',
    foldTrack: { start: 0, end: 1 },
    cameraTrack: { start: 0.5, end: 1 },
    exposedRegion: 'flat',
    transitionVh: 100,
  },
];

const params = { scrollY: 0, viewportHeight: 800, foldStart: 0, foldEnd: 1 };
const output = document.querySelector<HTMLPreElement>('#frame');

function render(): void {
  const stage = stages[0];
  if (stage === undefined || output === null) return;
  const layout: Layout = {
    viewportHeight: params.viewportHeight,
    stageTops: [0],
  };
  const frame = evaluate(params.scrollY, layout, [
    { ...stage, foldTrack: { start: params.foldStart, end: params.foldEnd } },
  ]);
  output.textContent = JSON.stringify(frame, null, 2);
}

const pane = new Pane({ title: 'Timeline' });
pane.addBinding(params, 'scrollY', { min: 0, max: 1200, step: 1 });
pane.addBinding(params, 'viewportHeight', { min: 320, max: 1400, step: 1 });
pane.addBinding(params, 'foldStart', { min: 0, max: 1 });
pane.addBinding(params, 'foldEnd', { min: 0, max: 1 });
pane.on('change', render);
render();
