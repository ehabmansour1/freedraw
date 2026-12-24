'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import type { Panel } from '@/editor/commands/types';
import { useEditor, useEditorApi, useEditorEnv } from '@/editor/context';
import { usePanels } from '@/editor/panels';
import { EagleEye } from './minimap/EagleEye';
import { Minimap } from './minimap/Minimap';
import type { Before } from './present/Present';

type PanelView = ComponentType<{ onClose: () => void }>;

/**
 * A panel whose file is fetched before anybody asks for it. React would wait
 * even for a file that is here already, and hold the panel back for a third of
 * a second, so then it is used directly.
 */
function early(load: () => Promise<PanelView>) {
  let here: PanelView | null = null;
  const Later: PanelView = dynamic(load, { ssr: false });
  function Early({ onClose }: { onClose: () => void }) {
    // Chosen once: another component would start the open panel anew.
    const [View] = useState<PanelView>(() => here ?? Later);
    return <View onClose={onClose} />;
  }
  const fetch = async () => {
    here = await load();
  };
  return Object.assign(Early, { fetch });
}

// People start to type at once in these two.
const Palette = early(() => import('./palette/Palette').then((m) => m.Palette));
const Search = early(() => import('./search/Search').then((m) => m.Search));

// Each panel is its own file on the network: most people open one or two of them in a visit.
const Outline = dynamic(() => import('./outline/Outline').then((m) => m.Outline), { ssr: false });
const Insert = dynamic(() => import('./insert/Insert').then((m) => m.Insert), { ssr: false });
const Stamps = dynamic(() => import('./stamps/Stamps').then((m) => m.Stamps), { ssr: false });
const Templates = dynamic(() => import('./templates/Templates').then((m) => m.Templates), { ssr: false });
const Diagram = dynamic(() => import('./diagram/Diagram').then((m) => m.Diagram), { ssr: false });
const Export = dynamic(() => import('./export/Export').then((m) => m.Export), { ssr: false });
const Help = dynamic(() => import('./help/Help').then((m) => m.Help), { ssr: false });
const Settings = dynamic(() => import('./settings/Settings').then((m) => m.Settings), { ssr: false });
const Replay = dynamic(() => import('./replay/Replay').then((m) => m.Replay), { ssr: false });
const Present = dynamic(() => import('./present/Present').then((m) => m.Present), { ssr: false });

/** Once the board is open and the browser has nothing to do. Without a keyboard a tap can wait for the file. */
function useEarlyFiles() {
  useEffect(() => {
    if (!matchMedia('(pointer: fine)').matches) return;
    // Without a network they are asked for again when they are needed.
    const load = () => void Promise.allSettled([Palette.fetch(), Search.fetch()]);
    if (typeof requestIdleCallback === 'undefined') {
      const timer = setTimeout(load, 2000);
      return () => clearTimeout(timer);
    }
    const idle = requestIdleCallback(load, { timeout: 4000 });
    return () => cancelIdleCallback(idle);
  }, []);
}

/** Tall panels on the side of the map. */
const COVERING: ReadonlySet<Panel> = new Set(['insert', 'table', 'stamps', 'outline']);

function panelFor(open: Panel, onClose: () => void): ReactNode {
  switch (open) {
    case 'palette':
      return <Palette onClose={onClose} />;
    case 'search':
      return <Search onClose={onClose} />;
    case 'outline':
      return <Outline onClose={onClose} />;
    case 'insert':
    case 'table':
      return <Insert key={open} table={open === 'table'} onClose={onClose} />;
    case 'stamps':
      return <Stamps onClose={onClose} />;
    case 'templates':
      return <Templates onClose={onClose} />;
    case 'diagram':
      return <Diagram onClose={onClose} />;
    case 'export':
      return <Export onClose={onClose} />;
    case 'help':
      return <Help onClose={onClose} />;
    case 'settings':
      return <Settings onClose={onClose} />;
    case 'replay':
      return <Replay onClose={onClose} />;
  }
}

/** Whatever the commands have opened, the map of the board, and presentation mode. */
export function Panels() {
  const open = usePanels((p) => p.open);
  const hide = usePanels((p) => p.hide);
  const mode = useEditor((s) => s.mode);
  const editor = useEditorApi();
  const { role } = useEditorEnv();
  useEarlyFiles();

  // Presenting starts from drawing or from reading, and leads back there.
  const before = useRef<Before>({ mode: role === 'view' ? 'view' : 'edit', selection: [] });
  useEffect(
    () =>
      editor.subscribe((now, old) => {
        if (now.mode === 'present' && old.mode !== 'present') before.current = { mode: old.mode, selection: old.selection };
      }),
    [editor],
  );

  // The next board must not open with the panel of this one.
  useEffect(() => hide, [hide]);

  if (mode === 'present') return <Present before={() => before.current} />;
  return (
    <>
      {!(open && COVERING.has(open)) && <Minimap />}
      <EagleEye />
      {open && panelFor(open, hide)}
    </>
  );
}
