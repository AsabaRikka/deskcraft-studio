import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle, WarningCircle, Info, ClockCounterClockwise, X } from '@phosphor-icons/react';
import type { ToastMessage } from '../../types';

interface Props {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
  onUndo: (batchId: string, toastId: string) => void;
}

export function ToastHost({ toasts, onDismiss, onUndo }: Props) {
  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-[380px] pointer-events-none">
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const Icon =
            t.tone === 'success' ? CheckCircle : t.tone === 'error' ? WarningCircle : Info;
          const iconColor =
            t.tone === 'success'
              ? 'text-emerald-600 dark:text-emerald-400'
              : t.tone === 'error'
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-blue-600 dark:text-blue-400';

          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className="pointer-events-auto surface-float rounded-2xl px-4 py-3 flex items-start gap-3"
            >
              <Icon size={20} weight="duotone" className={`${iconColor} shrink-0 mt-0.5`} />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold text-[var(--ink-primary)]">{t.title}</div>
                {t.description && (
                  <div className="text-[12px] text-[var(--ink-secondary)] mt-0.5 leading-relaxed">
                    {t.description}
                  </div>
                )}
                {t.undoBatchId && (
                  <button
                    onClick={() => onUndo(t.undoBatchId!, t.id)}
                    className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/12 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 text-[12px] font-semibold transition-colors cursor-pointer"
                  >
                    <ClockCounterClockwise size={14} weight="bold" />
                    <span>一键撤回本次整理</span>
                  </button>
                )}
              </div>
              <button
                onClick={() => onDismiss(t.id)}
                className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] p-0.5 cursor-pointer"
              >
                <X size={14} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
