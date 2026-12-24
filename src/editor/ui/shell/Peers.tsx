'use client';

import type { CSSProperties } from 'react';
import { IconButton, Menu, toast, Tooltip } from '@/components';
import { useI18n } from '@/i18n';
import { useEditor, useEditorApi } from '../../context';
import type { Peer } from '../../store';
import { follow, unfollow, useFollowing } from './peer-follow';
import s from './TopBar.module.css';

const SHOWN = 3;

/** First letters of the first two words. A word is never cut in the middle of a character. */
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => Array.from(w)[0] ?? '').join('\u200c');

/** Who else is drawing on this board now. A click goes to where they work, and along with them. */
export function Peers() {
  const { t } = useI18n();
  const editor = useEditorApi();
  const peers = useEditor((st) => st.peers);
  const following = useFollowing((st) => st.id);
  if (!peers.length) return null;

  const toggle = ({ id, name }: Peer) => {
    if (following === id) return unfollow();
    if (follow(editor, id)) return;
    toast(t(`لا يظهر مؤشر ${name} الآن. تنتقل اللوحة إليه عند ظهوره.`, `The pointer of ${name} is not on the board now. The board goes there when it appears.`));
  };
  const rest = peers.slice(SHOWN);
  return (
    <ul className={s.peers} aria-label={t('يرسمون الآن', 'Drawing now')}>
      {peers.slice(0, SHOWN).map((p) => (
        <li key={p.id}>
          <Tooltip
            describe={following === p.id}
            text={
              following === p.id
                ? t(`أنت مع ${p.name}. حرّك اللوحة للتوقف.`, `You are following ${p.name}. Move the board to stop.`)
                : t(`متابعة ${p.name}`, `Follow ${p.name}`)
            }
          >
            <button
              type="button"
              className={s.peer}
              style={{ '--peer': p.color } as CSSProperties}
              aria-label={t(`متابعة ${p.name}`, `Follow ${p.name}`)}
              aria-pressed={following === p.id}
              onClick={() => toggle(p)}
            >
              {initials(p.name)}
            </button>
          </Tooltip>
        </li>
      ))}
      {rest.length > 0 && (
        <li>
          <Menu
            align="end"
            trigger={
              <IconButton
                label={t(`آخرون: ${rest.map((p) => p.name).join('، ')}`, `Others: ${rest.map((p) => p.name).join(', ')}`)}
                className={s.peer}
                icon={<span className="ltr">+{rest.length}</span>}
              />
            }
            items={rest.map((p) => ({ id: p.id, label: t(`متابعة ${p.name}`, `Follow ${p.name}`), checked: following === p.id, onSelect: () => toggle(p) }))}
          />
        </li>
      )}
    </ul>
  );
}
