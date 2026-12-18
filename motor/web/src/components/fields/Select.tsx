// Themed replacement for <select>: native dropdown popups cannot be styled (colours, scrollbars) consistently
// across browsers. Button + listbox in a portal (inside the fullscreen element when there is one), keyboard
// navigation, typeahead, flips above the trigger when there is no room below.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label?: string;
  hint?: string;
  disabled?: boolean;
}

interface Props {
  value: string;
  options: (SelectOption | string)[];
  onChange(v: string): void;
  ariaLabel?: string;
  small?: boolean;
  disabled?: boolean;
  className?: string;
  title?: string;
  id?: string;
}

const norm = (o: SelectOption | string): SelectOption => (typeof o === 'string' ? { value: o, label: o } : o);

export function Select({ value, options, onChange, ariaLabel, small, disabled, className = '', title, id }: Props) {
  const opts = options.map(norm);
  const cur = opts.find((o) => o.value === value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxH: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ s: '', t: 0 });
  const listId = useId();

  const place = () => {
    const b = btn.current?.getBoundingClientRect();
    if (!b) return;
    const below = window.innerHeight - b.bottom - 8;
    const above = b.top - 8;
    const want = Math.min(280, opts.length * 28 + 8);
    const up = below < want && above > below;
    setPos({ left: Math.min(b.left, window.innerWidth - Math.max(b.width, 160) - 8), top: up ? b.top - 4 : b.bottom + 4, width: Math.max(b.width, 160), maxH: Math.max(120, Math.min(280, up ? above : below)), up });
  };

  const openList = () => {
    if (disabled) return;
    setActive(Math.max(0, opts.findIndex((o) => o.value === value)));
    place();
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  };
  const choose = (i: number) => {
    const o = opts[i];
    if (!o || o.disabled) return;
    if (o.value !== value) onChange(o.value);
    close();
  };

  useLayoutEffect(() => {
    if (!open) return;
    list.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => {
      const t = e.target as Node;
      if (list.current?.contains(t) || btn.current?.contains(t)) return;
      close(false);
    };
    const reflow = (e: Event) => {
      if (e.type === 'scroll' && list.current?.contains(e.target as Node)) return;
      close(false);
    };
    window.addEventListener('pointerdown', off, true);
    window.addEventListener('resize', reflow);
    window.addEventListener('scroll', reflow, true);
    return () => {
      window.removeEventListener('pointerdown', off, true);
      window.removeEventListener('resize', reflow);
      window.removeEventListener('scroll', reflow, true);
    };
  }, [open]);

  const move = (d: number) => {
    let i = active;
    for (let k = 0; k < opts.length; k++) {
      i = (i + d + opts.length) % opts.length;
      if (!opts[i].disabled) break;
    }
    setActive(i);
  };

  const onListKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'ArrowDown') move(1);
    else if (e.key === 'ArrowUp') move(-1);
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(opts.length - 1);
    else if (e.key === 'Enter' || e.key === ' ') choose(active);
    else if (e.key === 'Escape' || e.key === 'Tab') close();
    else if (e.key.length === 1) {
      const now = Date.now();
      typed.current = { s: (now - typed.current.t < 700 ? typed.current.s : '') + e.key.toLowerCase(), t: now };
      const i = opts.findIndex((o) => (o.label ?? o.value).toLowerCase().startsWith(typed.current.s));
      if (i >= 0) setActive(i);
    } else return;
    e.preventDefault();
  };

  const host = typeof document !== 'undefined' ? ((document.fullscreenElement as HTMLElement | null) ?? document.body) : null;

  return (
    <>
      <button
        ref={btn}
        id={id}
        type="button"
        className={`select ${small ? 'select-small' : ''} ${open ? 'open' : ''} ${className}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        title={title}
        disabled={disabled}
        onClick={() => (open ? close() : openList())}
        onKeyDown={(e) => {
          if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
            e.preventDefault();
            e.stopPropagation();
            openList();
          }
        }}
      >
        <span className="select-value ellipsis">{cur ? cur.label ?? cur.value : value || ''}</span>
        <ChevronDown size={13} className="select-chev" />
      </button>
      {open &&
        pos &&
        host &&
        createPortal(
          <div
            ref={list}
            id={listId}
            role="listbox"
            tabIndex={-1}
            aria-activedescendant={`${listId}-${active}`}
            className={`select-list ${pos.up ? 'up' : ''}`}
            style={{ left: pos.left, top: pos.up ? undefined : pos.top, bottom: pos.up ? window.innerHeight - pos.top : undefined, minWidth: pos.width, maxHeight: pos.maxH }}
            onKeyDown={onListKey}
          >
            {opts.map((o, i) => (
              <div
                key={o.value + i}
                id={`${listId}-${i}`}
                data-i={i}
                role="option"
                aria-selected={o.value === value}
                aria-disabled={o.disabled}
                className={`select-opt ${i === active ? 'active' : ''} ${o.value === value ? 'selected' : ''} ${o.disabled ? 'disabled' : ''}`}
                onPointerEnter={() => setActive(i)}
                onClick={() => choose(i)}
              >
                <span className="select-check">{o.value === value && <Check size={12} />}</span>
                <span className="grow ellipsis">{o.label ?? o.value}</span>
                {o.hint && <span className="muted small">{o.hint}</span>}
              </div>
            ))}
          </div>,
          host,
        )}
    </>
  );
}
