'use client';

import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '@/i18n';
import { Button } from './Button';
import { toast } from './toast';

const COPIED_FOR = 2_500;

export interface CopyButtonProps {
  text: string;
  label: string;
  /** Names what is copied, where several of these stand on one page. */
  name?: string;
  primary?: boolean;
}

export function CopyButton({ text, label, name, primary }: CopyButtonProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(0);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(0), COPIED_FOR);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(Date.now());
    } catch {
      toast(t('لم يسمح المتصفح بالنسخ. حدّد النص وانسخه بنفسك.', 'The browser did not allow copying. Select the text and copy it yourself.'), { tone: 'error' });
    }
  };
  const done = t('نُسخ', 'Copied');
  return (
    <>
      <Button variant={primary ? 'primary' : 'plain'} icon={copied ? <Check /> : <Copy />} onClick={() => void copy()}>
        {copied ? done : label}
        {name && !copied && <span className="sr-only"> {name}</span>}
      </Button>
      {/* Beside the button: what changes inside one is often not read out. */}
      <span role="status" className="sr-only">
        {copied ? done : ''}
      </span>
    </>
  );
}
