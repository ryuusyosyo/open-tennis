import React, { useEffect } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { useI18n } from '../i18n';
import type { ConfirmDialogProps } from './componentTypes';

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  danger = false,
  onConfirm,
  onCancel,
}) => {
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm rounded-2xl border-2 border-slate-300 bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
              danger
                ? 'border-red-300 bg-red-100 text-red-700'
                : 'border-court-green/30 bg-emerald-50 text-court-green'
            }`}
          >
            {danger ? (
              <AlertTriangle className="h-5 w-5" />
            ) : (
              <HelpCircle className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h3
              id="confirm-dialog-title"
              className="text-base font-extrabold text-slate-900 leading-snug"
            >
              {title}
            </h3>
            <p className="mt-1.5 text-sm font-medium text-slate-700 leading-relaxed whitespace-pre-line">
              {description}
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[46px] rounded-xl border-2 border-slate-300 bg-slate-100 px-4 text-sm font-bold text-slate-800 active:bg-slate-200"
          >
            {cancelLabel ?? t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-[46px] rounded-xl px-4 text-sm font-extrabold text-white shadow-sm active:opacity-90 ${
              danger ? 'bg-red-600 hover:bg-red-700' : 'bg-court-green hover:bg-court-greenLight'
            }`}
          >
            {confirmLabel ?? t('common.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
};
