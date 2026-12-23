'use client';

import dynamic from 'next/dynamic';
import { useEffect, useSyncExternalStore } from 'react';
import { toast } from '@/components';
import { useI18n } from '@/i18n';
import { closeSteps, installStore } from './install';
import { applyUpdate, startWorker, updateStore } from './worker';

const InstallSheet = dynamic(() => import('./InstallSheet').then((m) => m.InstallSheet), { ssr: false });

/** The longest delay a timer can hold: the message stays until it is answered. */
const STAYS = 2 ** 31 - 1;

export function PwaClient({ build }: { build: string }) {
  const { t } = useI18n();
  const ready = useSyncExternalStore(updateStore.subscribe, updateStore.get, () => false);
  const steps = useSyncExternalStore(installStore.subscribe, installStore.steps, () => false);

  useEffect(() => startWorker(build), [build]);

  useEffect(() => {
    if (!ready) return;
    return toast(t('نسخة جديدة جاهزة', 'A new version is ready'), {
      action: { label: t('تحديث', 'Update'), run: applyUpdate },
      ms: STAYS,
    });
  }, [ready, t]);

  return steps && <InstallSheet onClose={closeSteps} />;
}
