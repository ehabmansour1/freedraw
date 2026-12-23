'use client';

import { ExternalLink, Eye } from 'lucide-react';
import { Button, cx, IconButton, Island, LinkButton, LogoMark, Separator } from '@/components';
import { useI18n } from '@/i18n';
import { useEditorEnv } from '../../context';
import { BoardLanguage } from './BoardLanguage';
import { CommandIcon } from './icons';
import { MainMenu } from './MainMenu';
import { Peers } from './Peers';
import { SaveState } from './SaveState';
import { Title } from './Title';
import { CommandButton, useCommand } from './use-command';
import s from './TopBar.module.css';

/** How much room the bars have: `s` is a phone, `m` a tablet, `l` a laptop, `xl` a wide screen. */
export type Size = 's' | 'm' | 'l' | 'xl';

interface BarProps {
  size: Size;
  /** Readers see the name of the board but cannot change anything. */
  readOnly: boolean;
}

/** Where the board lives: way back, name, and whether it is saved. */
export function StartBar({ size, readOnly }: BarProps) {
  const home = useCommand('home');
  return (
    <Island as="header" className={cx(s.start, size === 's' && s.phone)}>
      {home.enabled && <IconButton label={home.label} icon={<LogoMark size={24} />} onClick={home.run} className={s.home} />}
      <Title readOnly={readOnly} />
      {readOnly ? <ViewOnly compact={size === 's'} /> : <SaveState compact={size !== 'xl'} />}
    </Island>
  );
}

function ViewOnly({ compact }: { compact: boolean }) {
  const { t } = useI18n();
  const text = t('للعرض فقط', 'View only');
  return (
    <span className={s.badge}>
      {compact ? <Eye role="img" aria-label={text} /> : text}
    </span>
  );
}

/** A phone has no zoom island. */
const VIEW = ['fit-all', 'fit-width', '-'];

/** What can be done with the board as a whole. */
export function EndBar({ size, readOnly }: BarProps) {
  const { t } = useI18n();
  const phone = size === 's';
  const share = useCommand('share');
  const copy = useCommand('duplicate-board');
  return (
    <Island role="toolbar" aria-label={t('اللوحة', 'Board')} className={cx(s.end, phone && s.phone)}>
      {!readOnly && !phone && (
        <>
          <CommandButton id="undo" />
          <CommandButton id="redo" />
          <Separator />
        </>
      )}
      <BoardLanguage size={phone ? 'button' : size === 'xl' ? 'full' : 'short'} />
      {!phone && <Peers />}
      {readOnly && !phone && (
        <>
          <CommandButton id="search" />
          <CommandButton id="present" />
          <CommandButton id="export" />
        </>
      )}
      {!readOnly && share.enabled && (phone ? <CommandButton id="share" /> : (
        <Button variant="primary" className={s.main} icon={<CommandIcon id="share" />} onClick={share.run}>{share.label}</Button>
      ))}
      {readOnly && copy.enabled && (phone ? <CommandButton id="duplicate-board" label={t('انسخ إلى لوحاتي', 'Copy to my boards')} /> : (
        <Button variant="primary" className={s.main} icon={<CommandIcon id="duplicate-board" />} onClick={copy.run}>
          {t('انسخ إلى لوحاتي', 'Copy to my boards')}
        </Button>
      ))}
      <MainMenu before={phone ? VIEW : []} />
    </Island>
  );
}

/** The only controls of a board inside another site, besides the zoom. */
export function EmbedBar() {
  const { t } = useI18n();
  const env = useEditorEnv();
  return (
    <Island className={s.end}>
      <BoardLanguage size="short" />
      {env.shareToken && (
        <LinkButton variant="ghost" className={s.main} icon={<ExternalLink />} href={`/s/${encodeURIComponent(env.shareToken)}`} target="_blank" rel="noopener">
          {t('افتح في رسم حُر', 'Open in freedraw')}
        </LinkButton>
      )}
    </Island>
  );
}
