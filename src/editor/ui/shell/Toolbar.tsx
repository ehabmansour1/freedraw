'use client';

import { ChevronDown, Ellipsis } from 'lucide-react';
import type { ReactNode } from 'react';
import { IconButton, Island, Menu, Popover, Separator } from '@/components';
import { useI18n } from '@/i18n';
import { useEditor, useEditorApi, useEditorEnv } from '../../context';
import type { EditorState, Tool } from '../../store';
import { LineSample, ShapeSample } from './samples';
import { LineMenu, PenMenu, ShapeMenu } from './ToolMenus';
import { CommandIcon } from './icons';
import { CommandButton, menuItems, useCommand } from './use-command';
import { useToolbar } from './use-toolbar';
import s from './Toolbar.module.css';

/** The tools, in the order of the original toolbar: move, draw, write, insert. */
export function Toolbar({ className }: { className?: string }) {
  const { t } = useI18n();
  const bar = useToolbar<HTMLDivElement>();
  return (
    <Island role="toolbar" aria-label={t('الأدوات', 'Tools')} className={className} {...bar}>
      <CommandButton id="tool-select" />
      <CommandButton id="tool-hand" />
      <Separator />
      <Split tool="shape" label={t('كل الأشكال', 'All shapes')} menu={(close) => <ShapeMenu close={close} />} />
      <Split tool="line" label={t('أنواع الأسهم والخطوط', 'Arrows and lines')} menu={(close) => <LineMenu close={close} />} />
      <Split tool="pen" label={t('الأقلام', 'Pens')} menu={(close) => <PenMenu close={close} />} />
      <TextButton />
      <CommandButton id="tool-note" />
      <CommandButton id="tool-frame" />
      <CommandButton id="image" />
      <CommandButton id="tool-eraser" />
      <Separator />
      <MoreTools />
    </Island>
  );
}

/** The variant of a tool that its button uses now: the last one chosen. */
const variantOf = (tool: Tool, { brush }: Pick<EditorState, 'brush'>): string => {
  if (tool === 'shape') return `shape-${brush.shape}`;
  if (tool === 'line') return `line-${brush.lineKind}`;
  return `pen-${brush.penMode}`;
};

export function useVariant(tool: 'shape' | 'line' | 'pen') {
  const id = useEditor((st) => variantOf(tool, st));
  return { id, icon: <VariantIcon id={id} /> };
}

function VariantIcon({ id }: { id: string }) {
  const { shape, lineKind } = useEditor((st) => ({ shape: st.brush.shape, lineKind: st.brush.lineKind }));
  if (id.startsWith('shape-')) return <ShapeSample kind={shape} className={s.sample} />;
  if (id.startsWith('line-') && id !== 'line-flow' && id !== 'line-plain') return <LineSample kind={lineKind} w={34} h={16} className={s.sample} />;
  if (id === 'pen-reed') return <ReedIcon />;
  return <CommandIcon id={id} />;
}

/** The slanted cut of a calligraphy pen, which no icon set has. */
export function ReedIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 3 9.5 13.5M21 8l-8.5 8.5M20 3l1 5M9.5 13.5 5 20.5l7.5-4M9.5 13.5l3 3M5 20.5l5-5" />
    </svg>
  );
}

function Split({ tool, label, menu }: { tool: 'shape' | 'line' | 'pen'; label: string; menu: (close: () => void) => ReactNode }) {
  const { id, icon } = useVariant(tool);
  return (
    <span className={s.split}>
      <CommandButton id={id} icon={icon} />
      <Popover label={label} side="bottom" align="center" trigger={<IconButton label={label} icon={<ChevronDown />} className={s.more} />}>
        {menu}
      </Popover>
    </span>
  );
}

/** The letter says "text" better than a Latin T does. */
export function TextButton() {
  const { t } = useI18n();
  return <CommandButton id="tool-text" icon={<span className={s.glyph} aria-hidden="true">{t('أب', 'A')}</span>} />;
}

const MORE = ['tool-lasso', 'tool-laser', '-', 'table', 'stamps', 'insert', '-', 'templates', 'diagram', 'open-file', '-', 'tool-lock'];

export function MoreTools({ extra = [] }: { extra?: readonly string[] }) {
  const { t, lang } = useI18n();
  const editor = useEditorApi();
  const env = useEditorEnv();
  const lasso = useCommand('tool-lasso').checked;
  const laser = useCommand('tool-laser').checked;
  useEditor((st) => st.toolLocked);
  return (
    <Menu
      align="end"
      trigger={
        <IconButton
          label={t('المزيد', 'More')}
          icon={lasso ? <CommandIcon id="tool-lasso" /> : laser ? <CommandIcon id="tool-laser" /> : <Ellipsis />}
          active={lasso || laser || undefined}
        />
      }
      items={menuItems([...extra, ...MORE], editor, env, lang)}
    />
  );
}
