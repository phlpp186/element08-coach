/**
 * The portal's dialog: a panel over a dimmed page, closed by Esc, the cross
 * or a click outside.
 */
import { useEffect, type ReactNode } from 'react';
import { useT } from '../i18n';

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const t = useT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="board max-h-[92vh] w-full max-w-lg space-y-3 overflow-y-auto p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 font-heading text-base text-text">{title}</h3>
          <button onClick={onClose} className="px-1 text-textDim hover:text-text" aria-label={t('Close')}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
