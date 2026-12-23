'use client';

import { Map as MapIcon } from 'lucide-react';
import { useState } from 'react';
import { Button, Field, IconButton, Island, Kbd, Popover, Separator } from '@/components';
import { useI18n } from '@/i18n';
import { zoomTo } from '../../commands/view';
import { useEditor, useEditorApi } from '../../context';
import { MAX_ZOOM, MIN_ZOOM } from '../../store';
import { useMinimap } from '../panels/minimap/state';
import { CommandIcon } from './icons';
import { CommandButton, useCommand } from './use-command';
import s from './ZoomIsland.module.css';

/** Minus, percentage, plus: the zoom island of the original map, and a button for the overview. */
export function ZoomIsland({ className, map = true }: { className?: string; map?: boolean }) {
  const { t } = useI18n();
  const { zoom, width } = useEditor((st) => ({ zoom: st.camera.z, width: st.viewport.w }));
  const [mapOpen, setMapOpen] = useMinimap(width);
  const percent = `${Math.round(zoom * 100)}%`;
  return (
    <Island role="group" aria-label={t('التكبير', 'Zoom')} className={className}>
      <CommandButton id="zoom-out" side="top" />
      <Popover
        side="top"
        align="center"
        label={t('التكبير', 'Zoom')}
        className={s.panel}
        trigger={
          <button type="button" className={s.percent} aria-label={t(`التكبير الآن ${percent}`, `Zoom is ${percent}`)}>
            <bdi>{percent}</bdi>
          </button>
        }
      >
        {(close) => <ZoomPanel close={close} />}
      </Popover>
      <CommandButton id="zoom-in" side="top" />
      {map && (
        <>
          <Separator />
          <IconButton label={t('خريطة اللوحة', 'Board map')} icon={<MapIcon />} side="top" active={mapOpen} onClick={() => setMapOpen(!mapOpen)} />
        </>
      )}
    </Island>
  );
}

const VIEWS = ['fit-all', 'fit-width', 'fit-selection', 'zoom-100'];

/** Arabic-Indic and Persian digits count too: they are what an Arabic keyboard on a phone types. */
const digits = (text: string) =>
  text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/[%٪\s]/g, '');

function ZoomPanel({ close }: { close: () => void }) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const [value, setValue] = useState(() => String(Math.round(editor.getState().camera.z * 100)));
  const percent = Number(digits(value));
  const valid = percent >= MIN_ZOOM * 100 && percent <= MAX_ZOOM * 100;
  const [least, most] = [Math.round(MIN_ZOOM * 100), Math.round(MAX_ZOOM * 100)];
  return (
    <>
      <form
        className={s.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          zoomTo(editor, percent / 100);
          close();
        }}
      >
        <Field
          data-autofocus
          label={t('نسبة التكبير', 'Zoom percentage')}
          inputMode="numeric"
          dir="ltr"
          value={value}
          error={valid ? null : t(`اكتب رقمًا بين ${least} و${most}`, `Type a number from ${least} to ${most}`)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setValue(e.target.value)}
        />
        <Button type="submit" variant="primary">{t('تطبيق', 'Apply')}</Button>
      </form>
      <div className={s.views}>
        {VIEWS.map((id) => <ViewButton key={id} id={id} close={close} />)}
      </div>
    </>
  );
}

function ViewButton({ id, close }: { id: string; close: () => void }) {
  const c = useCommand(id);
  if (!c.enabled) return null;
  return (
    <button type="button" className={s.view} onClick={() => { close(); c.run(); }}>
      <CommandIcon id={id} />
      <span>{c.label}</span>
      {c.shortcut && <Kbd keys={c.shortcut} />}
    </button>
  );
}
