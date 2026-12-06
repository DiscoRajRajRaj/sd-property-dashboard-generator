import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error';
  text: string;
}

interface ToastBannerProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  if (!toast) return null;

  const isError = toast.type === 'error';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-3 border-2 px-4 py-3 shadow-[4px_4px_0px_rgba(16,45,38,0.22)] ${
        isError
          ? 'border-[#8E2A2B] bg-[#FDF2F2] text-[#742021]'
          : 'border-sd-bronze bg-sd-forest text-sd-ivory'
      }`}
    >
      {isError ? (
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      ) : (
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-sd-bronze-light" aria-hidden="true" />
      )}
      <p className="text-sm font-medium leading-snug">{toast.text}</p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="ml-2 border border-transparent p-0.5 opacity-80 hover:border-current hover:opacity-100"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
