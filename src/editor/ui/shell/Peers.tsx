'use client';

import type { CSSProperties } from 'react';
import { Tooltip } from '@/components';
import { useI18n } from '@/i18n';
import { useEditor } from '../../context';
import s from './TopBar.module.css';

const SHOWN = 3;

/** First letters of the first two words. A word is never cut in the middle of a character. */
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => Array.from(w)[0] ?? '').join('\u200c');

/** Who else is drawing on this board now. */
export function Peers() {
  const { t } = useI18n();
  const peers = useEditor((st) => st.peers);
  if (!peers.length) return null;
  const rest = peers.slice(SHOWN);
  return (
    <ul className={s.peers} aria-label={t('يرسمون الآن', 'Drawing now')}>
      {peers.slice(0, SHOWN).map((p) => (
        <Tooltip key={p.id} text={p.name}>
          <li style={{ '--peer': p.color } as CSSProperties}>
            <span aria-hidden="true">{initials(p.name)}</span>
            <span className="sr-only">{p.name}</span>
          </li>
        </Tooltip>
      ))}
      {rest.length > 0 && (
        <Tooltip text={rest.map((p) => p.name).join(t('، ', ', '))}>
          <li>
            <span className="ltr">+{rest.length}</span>
          </li>
        </Tooltip>
      )}
    </ul>
  );
}
