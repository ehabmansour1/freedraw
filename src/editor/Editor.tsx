'use client';

import { Eye } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { cx, IconButton, Island } from '@/components';
import { loadFonts, rareFontsIn } from '@/engine/text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/lib/theme';
import { Canvas } from './Canvas';
import { watchTouched } from './commands/touched';
import { EditorProvider, useEditor, useEditorApi, useEditorEnv } from './context';
import type { EditorEnv } from './env';
import { listenForKeys } from './keyboard';
import { els, type Editor as EditorStore } from './store';
import { Panels } from './ui/panels';
import { BoardMenu } from './ui/shell/BoardMenu';
import { Chips } from './ui/shell/Chips';
import { ShellDialogs } from './ui/shell/Dialogs';
import { registerSurface } from './ui/shell/flip';
import { unfollow } from './ui/shell/peer-follow';
import { Hint } from './ui/shell/Hint';
import { openWell } from './ui/shell/open-well';
import { PhoneBar } from './ui/shell/PhoneBar';
import { watchPrint } from './ui/shell/print';
import { StartHere } from './ui/shell/StartHere';
import { StylePanel } from './ui/shell/StylePanel';
import { Toolbar } from './ui/shell/Toolbar';
import { EmbedBar, EndBar, StartBar, type Size } from './ui/shell/TopBar';
import { CommandButton } from './ui/shell/use-command';
import { ZoomIsland } from './ui/shell/ZoomIsland';
import s from './Editor.module.css';

export interface EditorProps {
  editor: EditorStore;
  /** What the page around the editor can do. Its identity may change on every render. */
  env: EditorEnv;
  /** Look, search and export, but no changes. Readers of a shared board get this without asking. */
  readOnly?: boolean;
  /** Inside another site: only the board, its language and the zoom. */
  embed?: boolean;
}

/** The whole editor. It fills the nearest positioned element around it. */
export function Editor({ editor, env, readOnly, embed }: EditorProps) {
  return (
    <EditorProvider editor={editor} env={env}>
      <Frame readOnly={readOnly || embed || env.role === 'view'} embed={!!embed} />
    </EditorProvider>
  );
}

/** From these widths on there is room for the bars of that size. */
const WIDTHS: [Size, number][] = [['xl', 1400], ['l', 1270], ['m', 720], ['s', 0]];
const sizeOf = (width: number): Size => WIDTHS.find(([, from]) => width >= from)![0];

/** Room that messages at the bottom need to stay clear of the bars. */
const TOAST_BOTTOM: Record<Size, number> = { xl: 20, l: 20, m: 78, s: 122 };

function useSize() {
  const ref = useRef<HTMLElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([entry]) => setSize(sizeOf(entry.contentRect.width)));
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  return [ref, size] as const;
}

function Frame({ readOnly, embed }: { readOnly: boolean; embed: boolean }) {
  const editor = useEditorApi();
  const env = useEditorEnv();
  const { theme } = useTheme();
  const { lang } = useI18n();
  const [root, size] = useSize();
  const surface = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const { mode, zen } = useEditor((st) => ({ mode: st.mode, zen: st.zen }));

  const latest = useRef(env);
  useEffect(() => {
    latest.current = { ...env, lang };
  });

  useLayoutEffect(() => editor.getState().set({ theme }), [editor, theme]);
  useLayoutEffect(() => {
    if (editor.getState().mode !== 'present') editor.getState().set({ mode: readOnly ? 'view' : 'edit' });
  }, [editor, readOnly]);

  useEffect(() => registerSurface(editor, surface.current!), [editor]);
  useEffect(() => watchTouched(editor, surface.current!), [editor]);
  useEffect(() => openWell(editor), [editor]);
  useEffect(() => watchPrint(editor), [editor]);
  useEffect(() => unfollow, [editor]);
  useEffect(() => listenForKeys(editor, () => latest.current, { embed }), [editor, embed]);

  // The first picture uses the real fonts, so that no word changes its place. A slow network does not hold it back for long.
  useEffect(() => {
    let live = true;
    const show = () => live && setReady(true);
    const timer = setTimeout(show, 900);
    void loadFonts(rareFontsIn(els(editor.getState()))).then(show, show);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [editor]);

  useEffect(() => {
    if (!size) return;
    const { style } = document.documentElement;
    style.setProperty('--toast-bottom', `${TOAST_BOTTOM[size]}px`);
    return () => void style.removeProperty('--toast-bottom');
  }, [size]);

  /*
   * Pressing a button must not take the focus from the text being edited on the
   * board, and arrow keys should go to the board again after a click on a tool.
   */
  const keepFocus = (e: MouseEvent) => {
    const target = e.target as Element;
    if (document.activeElement instanceof HTMLInputElement) return;
    if (target.closest('button') && !target.closest('[popover], dialog')) e.preventDefault();
  };

  const bars = size && mode !== 'present';
  return (
    <main ref={root} className={s.root} data-size={size ?? undefined} onMouseDown={keepFocus}>
      <div ref={surface} className={cx(s.surface, ready && s.ready)}>
        <Canvas />
      </div>
      {bars && (embed ? <EmbedBars /> : zen ? <ZenBar /> : <Bars size={size} readOnly={readOnly} />)}
      {!embed && (
        <>
          <Panels />
          <BoardMenu />
          <ShellDialogs />
        </>
      )}
    </main>
  );
}

function Bars({ size, readOnly }: { size: Size; readOnly: boolean }) {
  const phone = size === 's';
  const wide = size === 'l' || size === 'xl';
  return (
    <>
      {!readOnly && <StartHere />}
      <div className={s.top}>
        <StartBar size={size} readOnly={readOnly} />
        {wide && !readOnly && <Toolbar />}
        <EndBar size={size} readOnly={readOnly} />
      </div>
      {!readOnly && !phone && <StylePanel className={s.style} />}
      {!readOnly && size === 'm' && <Toolbar className={s.tools} />}
      {!readOnly && phone && <PhoneBar />}
      {/* Readers have no tools at the bottom, but a wide board opens so close that they need the way back to all of it. */}
      {readOnly && phone && (
        <Island className={s.whole}>
          <CommandButton id="fit-all" side="top" />
        </Island>
      )}
      {wide && <Hint className={s.hint} />}
      {!phone && <ZoomIsland className={cx(s.zoom, size === 'm' && !readOnly && s.raised)} />}
      <Chips className={s.chips} />
    </>
  );
}

function EmbedBars() {
  return (
    <>
      <div className={s.top}>
        <span />
        <EmbedBar />
      </div>
      <ZoomIsland className={s.zoom} map={false} />
    </>
  );
}

/** Focus mode leaves one way out on the screen. */
function ZenBar() {
  const { t } = useI18n();
  const editor = useEditorApi();
  return (
    <Island className={s.zen}>
      <IconButton label={t('إظهار الأدوات', 'Show the tools')} shortcut="Alt+Z" icon={<Eye />} onClick={() => editor.getState().set({ zen: false })} />
    </Island>
  );
}
