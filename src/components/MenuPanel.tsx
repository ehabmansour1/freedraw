'use client';

import { Check, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type ReactNode, type ToggleEvent } from 'react';
import { anchorTo, show, triggerOf, type Align, type Side } from './anchor';
import { cx } from './cx';
import { Kbd } from './Kbd';
import { closeLevel, enter, entering, focusItem, headsFor, isOpen, itemsOf, menuOf, openSub, subOf } from './menu-focus';
import { findLabel } from './typeahead';
import layer from './anchor.module.css';
import s from './Menu.module.css';

export interface MenuCommand {
  id: string;
  label: string;
  icon?: ReactNode;
  /** Like "Mod+D". Display only. */
  shortcut?: string;
  danger?: boolean;
  /** true or false makes the item a checkbox. */
  checked?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}
export interface MenuDivider {
  separator: true;
}
export interface MenuGroup {
  id: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  items: MenuItem[];
}
export type MenuItem = MenuCommand | MenuDivider | MenuGroup;

const HOVER_DELAY = 120;
const TRIANGLE_GRACE = 280;
const TYPING_PAUSE = 600;

interface MenuPanelProps {
  id: string;
  items: MenuItem[];
  popover: 'auto' | 'manual';
  side: Side;
  align: Align;
  label?: string;
  labelledBy?: string;
  /** What the panel sits next to; by default the button that opens it. */
  anchor?: (panel: HTMLElement) => HTMLElement | null;
  /** Closes every level and gives the focus back. */
  closeAll: () => void;
  onOpenChange: (open: boolean) => void;
  nested?: boolean;
}

/** One level of a menu: used by Menu, ContextMenu and by itself for submenus. */
export function MenuPanel(props: MenuPanelProps) {
  const { id, items, popover, side, align, label, labelledBy, anchor = triggerOf, closeAll, onOpenChange, nested } = props;
  const [open, setOpen] = useState(false);
  const release = useRef<(() => void) | null>(null);
  const typed = useRef({ text: '', time: 0 });
  const pointer = useRef({ x: 0, y: 0, timer: 0, target: null as Element | null });

  useEffect(
    () => () => {
      release.current?.();
      clearTimeout(pointer.current.timer);
    },
    [],
  );

  const beforeToggle = (e: ToggleEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const next = e.newState === 'open';
    release.current?.();
    release.current = null;
    const source = next && anchor(e.currentTarget);
    if (source) release.current = anchorTo(e.currentTarget, source);
    setOpen(next);
    onOpenChange(next);
  };

  const afterToggle = (e: ToggleEvent<HTMLDivElement>) => {
    const panel = e.currentTarget;
    if (e.target !== panel || e.newState !== 'open') return;
    if (entering.delete(panel)) focusItem(itemsOf(panel)[0]);
    // Opened with the pointer: keys must work, but nothing is chosen yet.
    else if (!nested) panel.focus({ preventScroll: true });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const panel = e.currentTarget;
    const list = itemsOf(panel);
    const at = list.indexOf(document.activeElement as HTMLElement);
    const item = list[at];
    const rtl = getComputedStyle(panel).direction === 'rtl';
    const inward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const outward = rtl ? 'ArrowRight' : 'ArrowLeft';

    if (e.key === 'Tab') return closeAll();
    if (e.key === 'Escape' || (nested && e.key === outward)) closeLevel(panel, nested ? undefined : closeAll);
    else if (e.key === 'ArrowDown') focusItem(list[(at + 1) % list.length]);
    else if (e.key === 'ArrowUp') focusItem(list[(at <= 0 ? list.length : at) - 1]);
    else if (e.key === 'Home') focusItem(list[0]);
    else if (e.key === 'End') focusItem(list.at(-1));
    else if (e.key === inward && item && subOf(item)) enter(item);
    else if (e.key === ' ' && item?.role === 'menuitemcheckbox') {
      // Space ticks and stays, Enter ticks and closes.
      const command = items.find((it) => 'onSelect' in it && it.id === item.dataset.id) as MenuCommand | undefined;
      command?.onSelect();
    } else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      const text = now - typed.current.time > TYPING_PAUSE ? e.key : typed.current.text + e.key;
      typed.current = { text, time: now };
      const labels = list.map((el) => el.querySelector(`.${s.label}`)?.textContent ?? '');
      // A first letter moves on from the current item; more letters refine it.
      focusItem(list[findLabel(labels, text, Math.max(0, at) + (text.length === 1 && at >= 0 ? 1 : 0))]);
    } else return;
    e.preventDefault();
  };

  const wait = (ms: number, target: Element, run: () => void) => {
    clearTimeout(pointer.current.timer);
    pointer.current.target = target;
    pointer.current.timer = window.setTimeout(() => {
      pointer.current.target = null;
      run();
    }, ms);
  };

  const point = (item: HTMLElement) => {
    if (document.activeElement !== item) focusItem(item);
    const sub = subOf(item);
    if (sub && !isOpen(sub)) wait(HOVER_DELAY, item, () => sub.isConnected && show(sub, item));
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const panel = e.currentTarget;
    const item = (e.target as Element).closest<HTMLButtonElement>('[role^="menuitem"]');
    if (e.pointerType === 'touch' || !item || item.disabled || menuOf(item) !== panel) return;
    const at = { x: e.clientX, y: e.clientY };
    const sub = openSub(panel);
    if (sub && sub.trigger !== item && headsFor(sub.panel, pointer.current, at)) {
      return wait(TRIANGLE_GRACE, item, () => item.matches(':hover') && point(item));
    }
    if (subOf(item)) Object.assign(pointer.current, at);
    if (pointer.current.target === item) return;
    clearTimeout(pointer.current.timer);
    pointer.current.target = null;
    point(item);
  };

  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    if (menuOf(e.target) !== e.currentTarget) return;
    const sub = openSub(e.currentTarget);
    if (sub && sub.trigger !== e.target) sub.panel.hidePopover();
  };

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    const to = e.relatedTarget;
    // Pressing the open menu's own button moves the focus there first; the click then closes the menu.
    if (!nested && to && !e.currentTarget.contains(to) && to !== anchor(e.currentTarget)) closeAll();
  };

  const has = (it: MenuItem) => ({
    check: 'checked' in it && it.checked !== undefined,
    icon: 'icon' in it && !!it.icon,
  });
  // Ticks share the column of the icons, unless one item needs both.
  const lead = items.some((it) => has(it).check || has(it).icon);
  const split = items.some((it) => has(it).check && has(it).icon);

  return (
    <div
      id={id}
      popover={popover}
      role="menu"
      aria-label={label}
      aria-labelledby={label ? undefined : labelledBy}
      tabIndex={-1}
      data-side={side}
      data-align={align}
      className={cx(layer.layer, s.menu, nested && s.nested)}
      onBeforeToggle={beforeToggle}
      onToggle={afterToggle}
      onKeyDown={onKeyDown}
      onPointerMove={onPointerMove}
      onFocus={onFocus}
      onBlur={onBlur}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {open &&
        items.map((it, i) =>
          'separator' in it ? (
            <hr key={`line-${i}`} className={s.line} aria-hidden="true" />
          ) : (
            <Row key={it.id} item={it} lead={lead} split={split} closeAll={closeAll} />
          ),
        )}
    </div>
  );
}

interface RowProps {
  item: MenuCommand | MenuGroup;
  /** Reserves the column for icons and ticks. */
  lead: boolean;
  /** Ticks get a column of their own. */
  split: boolean;
  closeAll: () => void;
}

function Row({ item, lead, split, closeAll }: RowProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const group = 'items' in item ? item : null;
  const command = 'onSelect' in item ? item : null;
  const tick = command?.checked && <Check />;
  const content = (
    <>
      {split && <span className={s.slot}>{tick}</span>}
      {lead && <span className={s.slot}>{split ? item.icon : (item.icon ?? tick)}</span>}
      <span className={s.label}>{item.label}</span>
    </>
  );

  if (group) {
    return (
      <>
        <button
          id={`${id}-item`}
          type="button"
          role="menuitem"
          tabIndex={-1}
          aria-haspopup="menu"
          aria-expanded={open}
          disabled={item.disabled}
          popoverTarget={id}
          popoverTargetAction="show"
          className={s.item}
          onClick={(e) => e.detail === 0 && enter(e.currentTarget)}
        >
          {content}
          <ChevronRight className={s.arrow} aria-hidden="true" />
        </button>
        <MenuPanel
          id={id}
          items={group.items}
          popover="auto"
          side="end"
          align="start"
          labelledBy={`${id}-item`}
          closeAll={closeAll}
          onOpenChange={setOpen}
          nested
        />
      </>
    );
  }
  return (
    <button
      type="button"
      role={command?.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
      aria-checked={command?.checked}
      tabIndex={-1}
      disabled={item.disabled}
      data-id={item.id}
      className={cx(s.item, command?.danger && s.danger)}
      onClick={() => {
        closeAll();
        command?.onSelect();
      }}
    >
      {content}
      {command?.shortcut && (
        <span className={s.keys} aria-hidden="true">
          <Kbd keys={command.shortcut} />
        </span>
      )}
    </button>
  );
}
