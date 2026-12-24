'use client';

import { useRef, type ReactNode } from 'react';
import { ColorSwatches, cx, Segmented, Slider } from '@/components';
import { fontStack, loadFonts } from '@/engine/text';
import { FILLS, STATUS, STATUS_KEYS, STROKES } from '@/engine/theme';
import type { FillStyle, FontKey, StatusKey } from '@/engine/types';
import { useI18n } from '@/i18n';
import { setStatus, setStyle } from '../../actions';
import { commandById } from '../../commands';
import { lineBrush, LINES, MARKERS, penBrush, PENS } from '../../commands/tools';
import { cellIn, divided, milestoneIn, useTouched } from '../../commands/touched';
import { useEditor, useEditorApi, useEditorEnv } from '../../context';
import type { Brush } from '../../store';
import { lineOf } from '../panels/shared/texts';
import { paintFill, paintPattern, paintStroke } from './paint';
import { statusName } from './part-entries';
import { FillSample, LineSample, PenSample } from './samples';
import type { StyleValues } from './style-values';
import { aligns, HEADS, ROUGHNESS, ROUTINGS, STYLES, WIDTHS } from './style-icons';
import { CommandButton } from './use-command';
import s from './StylePanel.module.css';

/** The rows of the style panel. Each one shows itself only when it means something. */

export interface RowsProps {
  values: StyleValues;
}

interface Option {
  value: string;
  ar: string;
  en: string;
  icon: ReactNode;
}

interface ChoiceProps {
  label: string;
  /** undefined: the selected elements differ. */
  value: string | number | undefined;
  options: readonly (Omit<Option, 'value'> & { value: string | number })[];
  onChange: (value: string) => void;
  /** Wide pictures, such as lines. */
  wide?: boolean;
  /** Pictures that point to the left. */
  turned?: boolean;
  /** A small button at the end of the row. */
  extra?: ReactNode;
}

/** A label and a few pictures to choose from. */
export function Choice({ label, value, options, onChange, wide, turned, extra }: ChoiceProps) {
  const { t } = useI18n();
  const known = options.some((o) => o.value === value);
  return (
    <div className={cx(s.row, !!extra && s.longer)}>
      <span className={s.label} aria-hidden="true">
        {label}
        {value === undefined && <small>{t('متعدد', 'Mixed')}</small>}
        {!known && typeof value === 'number' && <small><bdi>{Math.round(value * 10) / 10}</bdi></small>}
      </span>
      <div className={cx(s.choice, wide && s.wide, turned && s.turned)}>
        <Segmented
          compact
          label={value === undefined ? `${label} (${t('متعدد', 'mixed')})` : label}
          value={String(value ?? '')}
          options={options.map((o) => ({ value: String(o.value), label: t(o.ar, o.en), icon: o.icon }))}
          onChange={onChange}
        />
      </div>
      {extra}
    </div>
  );
}

/** Makes one undo step of a whole drag on a slider or in a colour picker. */
function useSteps() {
  const editor = useEditorApi();
  return { onStart: () => editor.getState().begin(), onEnd: () => editor.getState().end() };
}

const useStatusNames = () => {
  const { lang } = useI18n();
  const names = useEditor((st) => st.settings.statusNames);
  return (key: StatusKey) => statusName(names, key)[lang] || STATUS[key].name[lang];
};

/** The six statuses as they look on the board. */
function Statuses({ now, onPick }: { now: StatusKey | null | undefined; onPick: (key: StatusKey) => void }) {
  const nameOf = useStatusNames();
  return (
    <div className={s.statuses}>
      {STATUS_KEYS.map((key) => (
        <button key={key} type="button" title={nameOf(key)} aria-label={nameOf(key)} aria-pressed={now === key} onClick={() => onPick(key)}>
          <FillSample status={key} />
        </button>
      ))}
    </div>
  );
}

export function StatusRow({ values }: RowsProps) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const nameOf = useStatusNames();
  if (!values.has('status')) return null;
  const now = values.get<StatusKey | null>('status');
  return (
    <fieldset className={s.group}>
      <legend>
        {t('الحالة', 'Status')}
        <span className={s.now}>{now === undefined ? t('متعدد', 'Mixed') : now ? nameOf(now) : t('بلا حالة', 'None')}</span>
      </legend>
      <Statuses now={now} onPick={(key) => setStatus(editor, now === key ? null : key)} />
    </fieldset>
  );
}

const TABLE_PARTS = ['row-above', 'row-below', 'row-delete', 'column-before', 'column-after', 'column-delete', 'table-header'];
const TIMELINE_PARTS = ['milestone-before', 'milestone-after', 'milestone-earlier', 'milestone-later', 'milestone-delete'];

/**
 * Rows, columns and milestones without a right click, for fingers and keys. The
 * buttons work on the part that was touched last, and the heading says which.
 */
export function PartRows() {
  const { t } = useI18n();
  const editor = useEditorApi();
  const env = useEditorEnv();
  const { el, board } = useEditor((st) => ({ el: divided(st), board: st.viewLang }));
  useTouched();
  if (!el) return null;
  if (el.type === 'table') {
    const { row, col } = cellIn(el);
    return (
      <fieldset className={s.group}>
        <legend>
          {t('الخلية', 'Cell')}
          <span className={s.now}>{t(`الصف ${row + 1}، العمود ${col + 1}`, `Row ${row + 1}, column ${col + 1}`)}</span>
        </legend>
        <Parts ids={TABLE_PARTS} />
      </fieldset>
    );
  }
  const at = milestoneIn(el);
  const now = el.items.at(at);
  return (
    <fieldset className={s.group}>
      <legend>
        {t('المحطة', 'Milestone')}
        <span className={s.now} dir="auto">
          {(now && lineOf(now.title, board)) || t(`${at + 1} من ${el.items.length}`, `${at + 1} of ${el.items.length}`)}
        </span>
      </legend>
      {now && <Statuses now={now.status} onPick={(key) => void commandById(`milestone-${key}`).run(editor, env)} />}
      <Parts ids={TIMELINE_PARTS} />
    </fieldset>
  );
}

const Parts = ({ ids }: { ids: string[] }) => <div className={s.parts}>{ids.map((id) => <CommandButton key={id} id={id} />)}</div>;

export function ColorRows({ values }: RowsProps) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const gesture = useSteps();
  const pen = values.types.has('pen') && values.types.size === 1;
  const marker = pen && values.get('penMode') === 'marker';
  const fillStyle = values.get<FillStyle>('fillStyle');

  return (
    <>
      {values.has('stroke') && (
        <div className={s.colors}>
          <ColorSwatches
            showLabel
            label={pen ? t('الحبر', 'Ink') : values.types.size === 1 && values.types.has('text') ? t('لون النص', 'Text colour') : t('لون الخط', 'Line colour')}
            value={values.get<string>('stroke') ?? ''}
            colors={marker ? MARKERS : STROKES}
            onChange={(stroke) => (pen ? setStyle(editor, { penColor: stroke }) : paintStroke(editor, stroke))}
            {...gesture}
          />
        </div>
      )}
      {values.has('fill') && (
        <div className={s.colors}>
          <ColorSwatches
            showLabel
            role="fill"
            label={t('التعبئة', 'Fill')}
            // Nothing is ticked while the box is not painted at all.
            value={fillStyle === 'none' ? '' : (values.get<string>('fill') ?? '')}
            colors={FILLS}
            onChange={(fill) => paintFill(editor, fill)}
            {...gesture}
          />
        </div>
      )}
    </>
  );
}

const FILL_STYLES: { value: FillStyle; ar: string; en: string }[] = [
  { value: 'hachure', ar: 'خطوط مائلة', en: 'Hachure' },
  { value: 'cross', ar: 'خطوط متقاطعة', en: 'Cross-hatch' },
  { value: 'dots', ar: 'نقاط', en: 'Dots' },
  { value: 'solid', ar: 'لون كامل', en: 'Solid' },
  { value: 'none', ar: 'بلا تعبئة', en: 'No fill' },
];
/** Strong enough to tell the patterns apart at this size. */
const PATTERN = '#4dabf7';

export function LookRows({ values }: RowsProps) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const { onStart, onEnd } = useSteps();
  const set = (patch: Partial<Brush>) => setStyle(editor, patch);
  return (
    <>
      {values.has('fillStyle') && (
        <Choice
          wide
          label={t('النمط', 'Pattern')}
          value={values.get<FillStyle>('fillStyle')}
          options={FILL_STYLES.map((o) => ({ ...o, icon: <FillSample fillStyle={o.value} fill={PATTERN} /> }))}
          onChange={(v) => paintPattern(editor, v as FillStyle)}
        />
      )}
      {values.has('strokeWidth') && (
        <Choice label={t('السُّمك', 'Width')} value={values.get<number>('strokeWidth')} options={WIDTHS} onChange={(v) => set({ strokeWidth: Number(v) })} />
      )}
      {values.has('strokeStyle') && (
        <Choice label={t('نوع الخط', 'Stroke')} value={values.get<string>('strokeStyle')} options={STYLES} onChange={(v) => set({ strokeStyle: v as Brush['strokeStyle'] })} />
      )}
      {values.has('roughness') && (
        <Choice label={t('الأسلوب', 'Style')} value={values.get<number>('roughness')} options={ROUGHNESS} onChange={(v) => set({ roughness: Number(v) })} />
      )}
      {values.has('penWidth') && (
        <Slider
          label={t('السُّمك', 'Width')} min={1} max={24} value={values.get<number>('penWidth') ?? 4}
          format={(v) => (values.get('penWidth') === undefined ? t('متعدد', 'Mixed') : String(Math.round(v * 10) / 10))}
          onChange={(penWidth) => set({ penWidth })} onStart={onStart} onEnd={onEnd}
        />
      )}
      {values.has('opacity') && (
        <Slider
          label={t('العتامة', 'Opacity')} min={10} max={100} step={5} value={values.get<number>('opacity') ?? 100}
          format={(v) => (values.get('opacity') === undefined ? t('متعدد', 'Mixed') : `${v}%`)}
          onChange={(opacity) => set({ opacity })} onStart={onStart} onEnd={onEnd}
        />
      )}
    </>
  );
}

export function LineRows({ values }: RowsProps) {
  const { t, dir } = useI18n();
  const editor = useEditorApi();
  if (!values.has('lineKind')) return null;
  const set = (patch: Partial<Brush>) => setStyle(editor, patch);
  return (
    <>
      <Choice
        wide label={t('المعنى', 'Meaning')} value={values.get<string>('lineKind')}
        options={LINES.map((l) => ({ value: l.kind, ar: l.ar, en: l.en, icon: <LineSample kind={l.kind} w={40} h={14} /> }))}
        onChange={(v) => set(lineBrush(v as Brush['lineKind']))}
      />
      <Choice label={t('المسار', 'Path')} value={values.get<string>('routing')} options={ROUTINGS} onChange={(v) => set({ routing: v as Brush['routing'] })} />
      <Choice turned={dir === 'ltr'} label={t('أول الخط', 'Start')} value={values.get<string>('startHead')} options={HEADS} onChange={(v) => set({ startHead: v as Brush['startHead'] })} />
      <Choice turned={dir === 'rtl'} label={t('آخر الخط', 'End')} value={values.get<string>('endHead')} options={HEADS} onChange={(v) => set({ endHead: v as Brush['endHead'] })} />
    </>
  );
}

export function PenRow({ values }: RowsProps) {
  const { t } = useI18n();
  const editor = useEditorApi();
  if (!values.has('penMode')) return null;
  return (
    <Choice
      wide label={t('القلم', 'Pen')} value={values.get<string>('penMode')}
      options={PENS.map((p) => ({ value: p.mode, ar: p.ar, en: p.en, icon: <PenSample mode={p.mode} color={p.mode === 'marker' ? '#fcc419' : undefined} /> }))}
      onChange={(v) => {
        const mode = v as Brush['penMode'];
        if (values.brush) editor.getState().setBrush(penBrush(editor, mode));
        else setStyle(editor, { penMode: mode });
      }}
    />
  );
}

/** Names of the styles of writing, as a calligrapher would call them. */
const FONTS: { value: FontKey; ar: string; en: string }[] = [
  { value: 'hand', ar: 'رقعة', en: 'Hand' },
  { value: 'pen', ar: 'خط اليد', en: 'Pen' },
  { value: 'sans', ar: 'حديث', en: 'Clean' },
  { value: 'naskh', ar: 'نسخ', en: 'Naskh' },
  { value: 'mono', ar: 'ثابت العرض', en: 'Monospace' },
];

const SIZES = [
  { value: 16, ar: 'صغير', en: 'Small' },
  { value: 22, ar: 'وسط', en: 'Medium' },
  { value: 32, ar: 'كبير', en: 'Large' },
  { value: 48, ar: 'كبير جدًا', en: 'Extra large' },
];

export function TextRows({ values }: RowsProps) {
  const { t, lang } = useI18n();
  const editor = useEditorApi();
  /** The font chosen last for each selection. */
  const wishes = useRef(new Map<string, string>());
  const board = useEditor((st) => st.viewLang);
  const words = !values.brush && values.types.size === 1 && values.types.has('text');
  // The left button always aligns to the left, also when the interface reads the other way than the board.
  const sides = lang === board ? aligns(board) : aligns(board).reverse();
  const letters = t('أبج', 'Abc');
  return (
    <>
      {values.has('font') && (
        <Choice
          wide label={t('الخط', 'Font')} value={values.get<string>('font')}
          options={FONTS.map((f) => ({ ...f, icon: <span className={s.letters} style={{ fontFamily: fontStack(f.value, lang) }}>{letters}</span> }))}
          // The box is measured with the letters, so they have to be there first. Meant are the elements selected now, and a later choice for them wins.
          onChange={(v) => {
            const { selection } = editor.getState();
            const key = String(selection);
            wishes.current.set(key, v);
            void loadFonts([v as FontKey]).then(() => {
              if (wishes.current.get(key) === v) setStyle(editor, { font: v as FontKey }, selection);
            });
          }}
        />
      )}
      {values.has('fontSize') && (
        <Choice
          label={t('حجم النص', 'Size')} value={values.get<number>('fontSize')}
          options={SIZES.map((o, i) => ({ ...o, icon: <span className={s.letters} style={{ fontSize: 12 + i * 3.4 }}>{t('أ', 'A')}</span> }))}
          onChange={(v) => setStyle(editor, { fontSize: Number(v) })}
        />
      )}
      {values.has('align') && (
        <Choice
          label={t('المحاذاة', 'Align')} value={values.get<string>('align')} options={sides}
          onChange={(v) => setStyle(editor, { align: v as Brush['align'] })}
          extra={words && <CommandButton id="underline" className={s.extra} />}
        />
      )}
    </>
  );
}
