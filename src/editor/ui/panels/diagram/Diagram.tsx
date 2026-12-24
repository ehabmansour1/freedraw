'use client';

import { useDeferredValue, useId, useMemo, useState } from 'react';
import { Button, Dialog } from '@/components';
import { layoutDiagram, parseDiagram } from '@/diagram';
import { useEditor, useEditorApi } from '@/editor/context';
import { useI18n } from '@/i18n';
import { addToBoard } from '../shared/add';
import { boardImages } from '../shared/images';
import { Preview } from '../shared/Preview';
import { EXAMPLES, SIGNS } from './examples';
import s from './Diagram.module.css';

/** Errors after these wait until the first ones are solved. */
const MOST_ERRORS = 4;

/** Write steps and arrows as text, and see them as a drawing at once. */
export function Diagram({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const id = useId();
  const [lang, theme, names] = useEditor((st) => [st.viewLang, st.theme, st.settings.statusNames] as const);
  const [text, setText] = useState('');
  // A long text must not make typing slow.
  const written = useDeferredValue(text);
  const { els, errors } = useMemo(() => {
    const { diagram, errors: found } = parseDiagram(written);
    return { els: diagram.nodes.length ? layoutDiagram(diagram, { lang }).elements : [], errors: found };
  }, [written, lang]);

  const insert = () => {
    onClose();
    addToBoard(editor, els);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('مخطط من نص', 'Diagram from text')}
      size="l"
      className={s.dialog}
      footer={
        <Button variant="primary" disabled={!els.length} onClick={insert}>
          {t('إضافة إلى اللوحة', 'Add to the board')}
        </Button>
      }
    >
      <div className={s.body}>
        <div className={s.write}>
          <label htmlFor={id}>{t('اكتب كل خطوة أو علاقة في سطر', 'Write one step or relation per line')}</label>
          <textarea
            id={id}
            autoFocus
            rows={11}
            spellCheck={false}
            dir={text ? 'auto' : undefined}
            value={text}
            placeholder={t('الطلب -> المراجعة -> الاعتماد', 'Request -> Review -> Approval')}
            aria-describedby={errors.length ? `${id}-errors` : undefined}
            onChange={(e) => setText(e.target.value)}
          />
          <div className={s.examples} role="group" aria-label={t('أمثلة', 'Examples')}>
            <span aria-hidden="true">{t('أمثلة:', 'Examples:')}</span>
            {EXAMPLES.map((example) => (
              <button key={example.id} type="button" onClick={() => setText(example.text[lang])}>
                {t(example.name.ar, example.name.en)}
              </button>
            ))}
          </div>
          <ul id={`${id}-errors`} className={s.errors} aria-live="polite">
            {errors.slice(0, MOST_ERRORS).map((e) => (
              <li key={`${e.line}-${e.message.en}`}>
                <b>{t(`السطر ${e.line}:`, `Line ${e.line}:`)}</b> {t(e.message.ar, e.message.en)}
              </li>
            ))}
          </ul>
        </div>
        <div className={`${s.picture} paper`}>
          {els.length ? (
            <Preview els={els} images={boardImages(editor)} lang={lang} theme={theme} statusNames={names} inset={18} label={t('معاينة المخطط', 'Preview of the diagram')} />
          ) : (
            <p>{t('يظهر الرسم هنا أثناء الكتابة', 'The drawing appears here while you type')}</p>
          )}
        </div>
        <details className={s.help}>
          <summary>{t('كيف أكتب المخطط؟', 'How do I write a diagram?')}</summary>
          <dl>
            {SIGNS.map((x) => (
              <div key={x.sign.en}>
                <dt>
                  <bdi>{t(x.sign.ar, x.sign.en)}</bdi>
                </dt>
                <dd>{t(x.what.ar, x.what.en)}</dd>
              </div>
            ))}
          </dl>
          <p>{t('تُقبل أيضًا مخططات Mermaid البسيطة، والقائمة المتدرجة تصير خريطة ذهنية.', 'Simple Mermaid flowcharts work too, and an indented list becomes a mind map.')}</p>
        </details>
      </div>
    </Dialog>
  );
}
