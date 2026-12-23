'use client';

import { Kbd, Switch, Tooltip } from '@/components';
import type { LineKind, PenMode, ShapeKind } from '@/engine/types';
import { useI18n } from '@/i18n';
import { keepTool, LINES, PENS, SHAPES } from '../../commands/tools';
import { useEditor, useEditorApi } from '../../context';
import { LineSample, PenSample, ShapeSample } from './samples';
import { useCommand } from './use-command';
import { useToolbar } from './use-toolbar';
import s from './Toolbar.module.css';

/** What opens under the shape, line and pen tools. */

interface MenuProps {
  close: () => void;
}

export function ShapeMenu({ close }: MenuProps) {
  const bar = useToolbar<HTMLDivElement>('both');
  return (
    <>
      <div className={s.shapes} {...bar}>
        {SHAPES.map(({ kind }) => <ShapeTile key={kind} kind={kind} close={close} />)}
      </div>
      <Keep />
    </>
  );
}

function ShapeTile({ kind, close }: MenuProps & { kind: ShapeKind }) {
  const c = useCommand(`shape-${kind}`);
  const last = useEditor((st) => st.brush.shape === kind);
  return (
    <Tooltip text={c.label} shortcut={c.shortcut}>
      <button
        type="button"
        className={s.tile}
        aria-label={c.label}
        aria-pressed={c.checked}
        data-autofocus={last || undefined}
        onClick={() => {
          c.run();
          close();
        }}
      >
        <ShapeSample kind={kind} />
      </button>
    </Tooltip>
  );
}

export function LineMenu({ close }: MenuProps) {
  const bar = useToolbar<HTMLDivElement>('both');
  const last = useEditor((st) => st.brush.lineKind);
  return (
    <>
      <div className={s.rows} {...bar}>
        {LINES.map(({ kind }) => <Row key={kind} id={`line-${kind}`} last={kind === last} close={close} sample={{ line: kind }} />)}
      </div>
      <Keep />
    </>
  );
}

export function PenMenu({ close }: MenuProps) {
  const bar = useToolbar<HTMLDivElement>('both');
  const last = useEditor((st) => st.brush.penMode);
  return (
    <div className={s.rows} {...bar}>
      {PENS.map(({ mode }) => <Row key={mode} id={`pen-${mode}`} last={mode === last} close={close} sample={{ pen: mode }} />)}
    </div>
  );
}

interface RowProps extends MenuProps {
  id: string;
  /** The kind used last: the keyboard starts here. */
  last: boolean;
  sample: { line: LineKind } | { pen: PenMode };
}

function Row({ id, last, close, sample }: RowProps) {
  const c = useCommand(id);
  return (
    <button
      type="button"
      className={s.row}
      aria-pressed={c.checked}
      data-autofocus={last || undefined}
      onClick={() => {
        c.run();
        close();
      }}
    >
      {'line' in sample ? <LineSample kind={sample.line} /> : <PenSample mode={sample.pen} color={sample.pen === 'marker' ? '#fcc419' : undefined} />}
      <span>{c.label}</span>
      {c.shortcut && <Kbd keys={c.shortcut} />}
    </button>
  );
}

/** Pens always stay in the hand; the other tools give way to selecting after one element. */
function Keep() {
  const { t } = useI18n();
  const editor = useEditorApi();
  const on = useEditor((st) => st.toolLocked);
  return (
    <div className={s.keep}>
      <Switch label={t('إبقاء الأداة بعد الرسم', 'Keep the tool after drawing')} checked={on} onChange={(next) => keepTool(editor, next)} />
    </div>
  );
}
