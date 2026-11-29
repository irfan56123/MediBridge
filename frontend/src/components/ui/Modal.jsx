import { X } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

export default function Modal({ open, onClose, title, children, size = 'md', cancelText = 'Cancel' }) {
  useEffect(() => {
    const handleEsc = (e) => e.key === 'Escape' && onClose();
    if (open) {
      document.addEventListener('keydown', handleEsc);
      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.removeEventListener('keydown', handleEsc);
        document.body.style.overflow = previousOverflow;
      };
    }
    return undefined;
  }, [open, onClose]);

  if (!open) return null;

  const sizes = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' };

  return createPortal((
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto px-4 pb-6 pt-[8vh] sm:pt-[11vh]">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'relative w-full rounded-3xl border border-white/70 bg-surface shadow-2xl shadow-ink/15 max-h-[calc(92vh-1rem)] sm:max-h-[calc(89vh-1.5rem)] overflow-y-auto scrollbar-thin',
          sizes[size]
        )}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border/80 bg-white/95 px-6 py-5 backdrop-blur">
          <h3 className="font-display text-lg font-bold text-ink">{title}</h3>
          <button aria-label="Close dialog" onClick={onClose} className="rounded-xl p-2 text-ink/50 transition-colors hover:bg-paper hover:text-ink">
            <X size={18} />
          </button>
        </div>
        <div className="p-6">{children}</div>
        <div className="sticky bottom-0 flex justify-end border-t border-border/80 bg-white/95 px-6 py-4 backdrop-blur">
          <button type="button" onClick={onClose} className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-ink/70 transition-colors hover:bg-paper hover:text-ink">
            {cancelText}
          </button>
        </div>
      </div>
    </div>
  ), document.body);
}
