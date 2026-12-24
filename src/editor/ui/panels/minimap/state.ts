import { useEffect, useState } from 'react';
import { contentBox } from '@/editor/actions';
import { useEditorApi } from '@/editor/context';
import { boxContains } from '@/engine/geometry';
import { viewBox } from '../shared/camera';
import { deviceSetting } from '../shared/device';

const setting = deviceSetting('minimap');

/** Narrower screens have no room for a map unless somebody asks for it. */
const ROOMY = 900;
/** The map must not come and go while the board is still moving. */
const REST = 400;

/** Is part of the drawing outside the screen? Only then does a map have something to show. */
function useBeyond(asked: boolean): boolean {
  const editor = useEditorApi();
  const [beyond, setBeyond] = useState(false);
  useEffect(() => {
    if (!asked) return;
    let timer = 0;
    const look = () => {
      const { camera, viewport } = editor.getState();
      const box = contentBox(editor);
      setBeyond(!!box && !boxContains(viewBox(camera, viewport), box));
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(look, REST);
    };
    later();
    const stop = editor.subscribe((now, old) => {
      if (now.camera !== old.camera || now.base !== old.base || now.viewport !== old.viewport) later();
    });
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [editor, asked]);
  return asked && beyond;
}

/**
 * Is the map open on this device? `width` is the width of the board. Until
 * somebody decides, it opens on a roomy screen when the board does not fit on it.
 */
export function useMinimap(width: number): [open: boolean, setOpen: (open: boolean) => void] {
  const chosen = setting.use();
  const beyond = useBeyond(!chosen && width >= ROOMY);
  return [chosen ? chosen === 'on' : beyond, (open) => setting.set(open ? 'on' : 'off')];
}
