import { useEffect, useRef, useState } from "react";

const ACTION_TOAST_EVENT = "mrwallpaper:action-toast";

type ToastAction = { label: string; onClick: () => void };

type ActionToastDetail = {
  message: string;
  action?: ToastAction;
};

/** A short note at the bottom of the screen, with an optional button such as Undo. */
export function showActionToast(message: string, action?: ToastAction) {
  if (typeof window === "undefined" || !message.trim()) return;
  window.dispatchEvent(
    new CustomEvent<ActionToastDetail>(ACTION_TOAST_EVENT, {
      detail: { message: message.trim(), action },
    }),
  );
}

export function ActionToastViewport() {
  const [toast, setToast] = useState<ActionToastDetail | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<ActionToastDetail>).detail;
      if (!detail?.message) return;

      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      setToast(detail);
      // A toast with a button stays longer, so there is time to press it.
      timerRef.current = window.setTimeout(() => {
        setToast(null);
        timerRef.current = null;
      }, detail.action ? 5_000 : 2_200);
    };

    window.addEventListener(ACTION_TOAST_EVENT, onToast);
    return () => {
      window.removeEventListener(ACTION_TOAST_EVENT, onToast);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  if (!toast) return null;
  const action = toast.action;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-20 z-[90] flex justify-center px-4 lg:bottom-6"
    >
      <div className="flex max-w-sm items-center gap-3 rounded-full border border-border bg-surface/95 px-4 py-2 text-center text-sm font-medium text-fg shadow-[var(--shadow-border)] backdrop-blur-md">
        <span>{toast.message}</span>
        {action ? (
          <button
            type="button"
            onClick={() => {
              if (timerRef.current !== null) window.clearTimeout(timerRef.current);
              timerRef.current = null;
              setToast(null);
              action.onClick();
            }}
            className="pointer-events-auto -my-1 -mr-2 min-h-9 shrink-0 rounded-full px-3 font-semibold text-accent hover:bg-elevated"
          >
            {action.label}
          </button>
        ) : null}
      </div>
    </div>
  );
}
