import {CheckCircle2, Info, AlertCircle, X} from 'lucide-react';
import {useApp} from '../../context/AppContext';

export function ToastContainer() {
  const {toasts, dismissToast} = useApp();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2.5"
      role="region"
      aria-label="Notifications"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.type === 'success' ? CheckCircle2 : toast.type === 'error' ? AlertCircle : Info;
        const tone =
          toast.type === 'success'
            ? 'rdx-surface border-emerald-500/40 rdx-heading'
            : toast.type === 'error'
              ? 'rdx-surface border-red-500/40 rdx-heading'
              : 'rdx-surface border-[var(--rdx-accent)]/40 rdx-heading';
        const iconColor =
          toast.type === 'success'
            ? 'text-emerald-600 dark:text-emerald-400'
            : toast.type === 'error'
              ? 'text-red-600 dark:text-red-400'
              : 'rdx-accent-text';

        return (
          <div
            key={toast.id}
            className={`flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg transition-all duration-150 ${tone}`}
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`} />
            <p className="flex-1 text-sm font-medium leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="rdx-muted rounded-md p-1 transition-colors hover:bg-[var(--rdx-surface-muted)] hover:text-[var(--rdx-heading)]"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
