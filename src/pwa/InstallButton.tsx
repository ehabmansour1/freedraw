'use client';

import { Download } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { Button, type ButtonProps } from '@/components';
import { useI18n } from '@/i18n';
import { install, installStore, type InstallWay } from './install';

/** How this browser can install the app, or null when there is nothing to offer. */
export const useInstall = (): InstallWay => useSyncExternalStore(installStore.subscribe, installStore.way, () => null);

export type InstallButtonProps = Omit<ButtonProps, 'onClick'>;

/** "Install the app". Not there when the app is installed or the browser cannot do it. */
export function InstallButton({ children, icon = <Download />, ...rest }: InstallButtonProps) {
  const { t } = useI18n();
  if (!useInstall()) return null;
  return (
    <Button icon={icon} {...rest} onClick={() => void install()}>
      {children ?? t('تثبيت التطبيق', 'Install the app')}
    </Button>
  );
}
