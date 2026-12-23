import { deviceSetting } from '../shared/device';

const setting = deviceSetting('minimap');

/** Narrower screens have no room for a map unless somebody asks for it. */
const ROOMY = 900;

/** Is the map open on this device? `width` is the width of the board. */
export function useMinimap(width: number): [open: boolean, setOpen: (open: boolean) => void] {
  const chosen = setting.use();
  return [chosen ? chosen === 'on' : width >= ROOMY, (open) => setting.set(open ? 'on' : 'off')];
}
