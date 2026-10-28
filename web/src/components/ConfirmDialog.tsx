// A themed confirm dialog (never the browser's own confirm()) and a themed checkbox for its options.
import { useEffect, useId, useRef } from 'react';
import { Loader2, X } from 'lucide-react';

export function Checkbox({ checked, onChange, disabled, children }: { checked: boolean; onChange(v: boolean): void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <label className={`cbox ${disabled ? 'disabled' : ''}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="cbox-box" aria-hidden>
        <svg viewBox="0 0 16 16" width="12" height="12">
          <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="cbox-label">{children}</span>
    </label>
  );
}

export interface ConfirmDialogProps {
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  /** red confirm button (deleting) */
  danger?: boolean;
  busy?: boolean;
  /** shown under the body, e.g. a server error */
  error?: string | null;
  /** an extra button between Cancel and the confirm one */
  secondary?: { label: string; run(): void; danger?: boolean };
  confirmDisabled?: boolean;
  onConfirm(): void;
  onCancel(): void;
}

export function ConfirmDialog({ title, children, confirmLabel, danger, busy, error, secondary, confirmDisabled, onConfirm, onCancel }: ConfirmDialogProps) {
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // destructive dialogs start on Cancel: Enter never deletes by accident
    cancelRef.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
      if (e.key === 'Tab' && box.current) {
        // keep the focus inside the dialog
        const f = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), a[href]')];
        if (!f.length) return;
        const i = f.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && i <= 0) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && i === f.length - 1) {
          e.preventDefault();
          f[0].focus();
        }
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [busy, onCancel]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div className="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby={titleId} ref={box}>
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button className="icon-btn" onClick={onCancel} disabled={busy} title="Close" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="confirm-body">{children}</div>
        {error && <div className="confirm-error">{error}</div>}
        <div className="modal-foot confirm-foot">
          <button className="btn" ref={cancelRef} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <div className="grow" />
          {secondary && (
            <button className={`btn ${secondary.danger ? 'btn-danger' : ''}`} onClick={secondary.run} disabled={busy}>
              {secondary.label}
            </button>
          )}
          <button className={`btn ${danger ? 'btn-danger-solid' : 'btn-primary'}`} onClick={onConfirm} disabled={busy || confirmDisabled}>
            {busy && <Loader2 size={14} className="spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
