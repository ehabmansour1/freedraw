import type { ComponentPropsWithRef, ElementType } from 'react';
import { cx } from './cx';
import s from './Island.module.css';

export type IslandProps<T extends ElementType = 'div'> = {
  as?: T;
  /** Stacks the content, for toolbars at the side of the board. */
  column?: boolean;
} & Omit<ComponentPropsWithRef<T>, 'as' | 'column'>;

/** White floating card that holds controls above the paper. */
export function Island<T extends ElementType = 'div'>({ as, column, className, ...rest }: IslandProps<T>) {
  const Tag: ElementType = as ?? 'div';
  return <Tag className={cx(s.island, column && s.column, className)} {...rest} />;
}

/** Thin line between groups of controls in an island. */
export function Separator() {
  return <span className={s.sep} aria-hidden="true" />;
}
