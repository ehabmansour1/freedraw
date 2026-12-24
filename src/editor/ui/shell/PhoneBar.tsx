'use client';

import { X } from 'lucide-react';
import { useEffect, useRef, type CSSProperties } from 'react';
import { IconButton, Island } from '@/components';
import { boundsOf } from '@/engine/geometry';
import { themed } from '@/engine/theme';
import { useI18n } from '@/i18n';
import { LINES, PENS, SHAPES } from '../../commands/tools';
import { useEditor, useEditorApi } from '../../context';
import { getEl, selected, type Editor, type Tool } from '../../store';
import { glide } from '../panels/shared/camera';
import { LineSample, PenSample, ShapeSample } from './samples';
import { useShell } from './state';
import { StyleRows, useStyleValues } from './StylePanel';
import { MoreTools, TextButton, useVariant } from './Toolbar';
import { CommandButton, useCommand } from './use-command';
import { useToolbar } from './use-toolbar';
import s from './PhoneBar.module.css';

const TOP_BAR = 64;

/** Tools at the bottom of a phone, within reach of the thumb. Everything else is one tap further away. */
export function PhoneBar() {
  const { t } = useI18n();
  const sheet = useShell((st) => st.sheet);
  const values = useStyleValues();
  const bar = useToolbar<HTMLDivElement>();
  const shape = useVariant('shape');
  const line = useVariant('line');
  const pen = useVariant('pen');
  if (sheet && values) return <StyleSheet />;
  return (
    <div className={s.bottom}>
      <div className={s.above}>
        <Island className={s.undo}>
          <CommandButton id="undo" side="top" />
          <CommandButton id="redo" side="top" />
          <CommandButton id="fit-all" side="top" />
        </Island>
        <Options />
        {values && <StyleChip />}
      </div>
      <Island role="toolbar" aria-label={t('الأدوات', 'Tools')} className={s.tools} {...bar}>
        <CommandButton id="tool-select" side="top" />
        <CommandButton id={pen.id} icon={pen.icon} side="top" />
        <CommandButton id={shape.id} icon={shape.icon} side="top" />
        <CommandButton id={line.id} icon={line.icon} side="top" />
        <TextButton />
        <CommandButton id="tool-note" side="top" />
        <CommandButton id="tool-eraser" side="top" />
        <MoreTools extra={['tool-hand', 'tool-frame', 'image', '-']} />
      </Island>
    </div>
  );
}

const VARIANTS: Partial<Record<Tool, string[]>> = {
  shape: SHAPES.map((o) => `shape-${o.kind}`),
  line: LINES.map((o) => `line-${o.kind}`),
  pen: PENS.map((o) => `pen-${o.mode}`),
};

/** What the active tool can draw, or what can be done with the selection. Scrolls sideways when it is long. */
function Options() {
  const { t } = useI18n();
  const { tool, some } = useEditor((st) => ({ tool: st.tool, some: st.selection.length > 0 }));
  const ids = VARIANTS[tool];
  if (ids) {
    return (
      <Island role="group" aria-label={t('أنواع الأداة', 'Kinds of this tool')} className={s.options} key={tool}>
        {ids.map((id) => <VariantTile key={id} id={id} />)}
      </Island>
    );
  }
  if (!some) return <span />;
  return (
    <Island role="group" aria-label={t('المحدد', 'Selection')} className={s.options}>
      {['edit-text', 'duplicate', 'lock', 'group', 'delete'].map((id) => <CommandButton key={id} id={id} hide side="top" />)}
    </Island>
  );
}

function VariantTile({ id }: { id: string }) {
  const c = useCommand(id);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (c.checked) ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [c.checked]);
  const [type, kind] = id.split('-');
  const shape = SHAPES.find((o) => o.kind === kind);
  const line = LINES.find((o) => o.kind === kind);
  const pen = PENS.find((o) => o.mode === kind);
  return (
    <button ref={ref} type="button" className={s.tile} aria-label={c.label} aria-pressed={c.checked} onClick={c.run}>
      {type === 'shape' && shape && <ShapeSample kind={shape.kind} />}
      {type === 'line' && line && <LineSample kind={line.kind} w={40} h={16} />}
      {type === 'pen' && pen && <PenSample mode={pen.mode} color={pen.mode === 'marker' ? '#fcc419' : undefined} />}
    </button>
  );
}

/** Shows the colour in use; opens everything about the look. */
function StyleChip() {
  const { t } = useI18n();
  const theme = useEditor((st) => st.theme);
  const values = useStyleValues();
  if (!values) return null;
  const ink = values.get<string>('stroke') ?? '#868e96';
  const fill = values.has('fill') && values.get('fillStyle') !== 'none' ? values.get<string>('fill') : undefined;
  const colors = { '--ink-now': themed(ink, theme), '--fill-now': fill ? themed(fill, theme, 'fill') : 'transparent' } as CSSProperties;
  return (
    <Island className={s.chip}>
      <IconButton
        label={t('الألوان والشكل', 'Colours and style')}
        icon={<span className={s.dot} style={colors} />}
        side="top"
        onClick={() => useShell.setState({ sheet: true })}
      />
    </Island>
  );
}

/** The sheet covers half of the screen: what it changes moves into the other half. */
function uncover(editor: Editor, edge: number) {
  const s = editor.getState();
  const box = boundsOf(selected(s), (id) => getEl(s, id));
  if (!box || (box.y + box.h - s.camera.y) * s.camera.z < edge) return;
  glide(editor, { ...s.camera, y: box.y + box.h / 2 - (TOP_BAR + edge) / 2 / s.camera.z });
}

/** Not a modal: the board stays visible and shows every change at once. */
function StyleSheet() {
  const { t } = useI18n();
  const editor = useEditorApi();
  const root = useRef<HTMLElement>(null);
  const close = () => useShell.setState({ sheet: false });
  useEffect(() => {
    root.current!.focus({ preventScroll: true });
    uncover(editor, root.current!.offsetTop);
  }, [editor]);
  return (
    <Island
      as="section"
      ref={root}
      tabIndex={-1}
      aria-label={t('الألوان والشكل', 'Colours and style')}
      className={s.sheet}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        close();
      }}
    >
      <header>
        <h2>{t('الألوان والشكل', 'Colours and style')}</h2>
        <IconButton label={t('إغلاق', 'Close')} icon={<X />} onClick={close} side="top" />
      </header>
      <div className={s.scroll}>
        <StyleRows />
      </div>
    </Island>
  );
}
