/** True for the board's own canvases, false for panels, the small map and everything else. */
export const onBoard = (target: EventTarget | null) =>
  target instanceof HTMLCanvasElement && !target.hasAttribute('role') && !target.closest('section, dialog, button');
