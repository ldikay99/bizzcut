// Overflow menu of a dashboard card: a button that opens a themed menu in a portal (never clipped by the card),
// placed under the button or above it when there is no room, with arrow-key navigation, Escape and click-away.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';
import { linkProps } from '../../lib/router';

export type MenuEntry =
  | {
      label: string;
      icon?: React.ReactNode;
      /** in-app link (keeps open-in-new-tab) */
      href?: string;
      /** a file download */
      download?: string;
      run?(): void;
      danger?: boolean;
      disabled?: boolean;
      hint?: string;
      title?: string;
    }
  | 'sep'
  | { heading: string };

export function MenuButton({ items, label, className = '', onOpenChange }: { items: MenuEntry[]; label: string; className?: string; onOpenChange?(open: boolean): void }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean; maxH: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  const place = () => {
    const b = btn.current?.getBoundingClientRect();
    if (!b) return;
    const W = 232;
    const below = window.innerHeight - b.bottom - 8;
    const above = b.top - 8;
    const want = Math.min(420, items.length * 32 + 12);
    const up = below < want && above > below;
    setPos({ left: Math.max(8, Math.min(b.right - W, window.innerWidth - W - 8)), top: up ? b.top - 4 : b.bottom + 4, up, maxH: Math.max(140, Math.min(420, up ? above : below)) });
  };
  const toggle = (v: boolean) => {
    if (v) place();
    setOpen(v);
    onOpenChange?.(v);
  };
  const close = (refocus = true) => {
    toggle(false);
    if (refocus) btn.current?.focus();
  };
  const focusable = () => [...(list.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])];

  useLayoutEffect(() => {
    if (open) focusable()[0]?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (list.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node)) return;
      close(false);
    };
    const shut = () => close(false);
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('resize', shut);
    window.addEventListener('scroll', shut, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('resize', shut);
      window.removeEventListener('scroll', shut, true);
    };
  }, [open]);

  const onKey = (e: React.KeyboardEvent) => {
    const f = focusable();
    const i = f.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      f[(i + (e.key === 'ArrowDown' ? 1 : -1) + f.length) % f.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      f[e.key === 'Home' ? 0 : f.length - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') close(false);
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`icon-btn home-menu-btn ${open ? 'open' : ''} ${className}`}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          toggle(!open);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            toggle(true);
          }
        }}
      >
        <MoreHorizontal size={16} />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={list}
            id={id}
            className={`menu home-menu ${pos.up ? 'up' : ''}`}
            role="menu"
            aria-label={label}
            style={{ left: pos.left, top: pos.top, maxHeight: pos.maxH, transform: pos.up ? 'translateY(-100%)' : undefined }}
            onKeyDown={onKey}
          >
            {items.map((it, i) => {
              if (it === 'sep') return <div key={i} className="home-menu-sep" role="separator" />;
              if ('heading' in it)
                return (
                  <div key={i} className="home-menu-heading" role="presentation">
                    {it.heading}
                  </div>
                );
              const body = (
                <>
                  <span className="home-menu-icon" aria-hidden>
                    {it.icon}
                  </span>
                  <span className="home-menu-label ellipsis">{it.label}</span>
                  {it.hint && <span className="home-menu-hint">{it.hint}</span>}
                </>
              );
              const cls = `menu-item home-menu-item ${it.danger ? 'danger' : ''}`;
              if (it.href && !it.disabled) {
                const lp = it.download === undefined ? linkProps(it.href) : { href: it.href };
                return (
                  <a
                    key={i}
                    role="menuitem"
                    tabIndex={-1}
                    className={cls}
                    title={it.title}
                    {...lp}
                    download={it.download}
                    onClick={(e) => {
                      close(false);
                      if ('onClick' in lp) lp.onClick(e);
                    }}
                  >
                    {body}
                  </a>
                );
              }
              return (
                <button
                  key={i}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={cls}
                  title={it.title}
                  aria-disabled={it.disabled || undefined}
                  onClick={() => {
                    if (it.disabled) return;
                    close(false);
                    it.run?.();
                  }}
                >
                  {body}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
