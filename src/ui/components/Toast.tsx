import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ImageUp,
  Info,
  X,
} from "lucide-react";
import { t } from "../../platform/i18n";
import type {
  ToastActionIcon,
  ToastKind,
  ToastState,
} from "../store/useVaultStore";

interface ToastProps {
  toast: ToastState;
  onDismiss: () => void;
}

const TOAST_ICON: Record<ToastKind, typeof Info> = {
  success: CheckCircle2,
  info: Info,
  warning: AlertTriangle,
  error: AlertCircle,
};

const TOAST_SURFACE =
  "border-slate-200/90 bg-white/95 text-slate-800 shadow-xl shadow-slate-900/12 ring-1 ring-slate-900/5 backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-800/95 dark:text-slate-100 dark:shadow-black/50 dark:ring-white/10";

const SEMANTIC_ICON_TONE: Record<ToastKind, { text: string; badge: string }> = {
  error: {
    text: "text-rose-600 dark:text-rose-400",
    badge:
      "bg-rose-50 text-rose-600 ring-1 ring-rose-500/15 dark:bg-rose-500/15 dark:text-rose-400 dark:ring-rose-400/20",
  },
  warning: {
    text: "text-amber-600 dark:text-amber-400",
    badge:
      "bg-amber-50 text-amber-600 ring-1 ring-amber-500/15 dark:bg-amber-500/15 dark:text-amber-400 dark:ring-amber-400/20",
  },
  success: {
    text: "text-emerald-600 dark:text-emerald-400",
    badge:
      "bg-emerald-50 text-emerald-600 ring-1 ring-emerald-500/15 dark:bg-emerald-500/15 dark:text-emerald-400 dark:ring-emerald-400/20",
  },
  info: {
    text: "text-sky-600 dark:text-sky-400",
    badge:
      "bg-sky-50 text-sky-600 ring-1 ring-sky-500/15 dark:bg-sky-500/15 dark:text-sky-400 dark:ring-sky-400/20",
  },
};

const ACTION_ICON: Record<ToastActionIcon, typeof ImageUp> = {
  "import-qr": ImageUp,
};

export function Toast({ toast, onDismiss }: ToastProps) {
  const Icon = TOAST_ICON[toast.kind];
  const iconTone = SEMANTIC_ICON_TONE[toast.kind];
  const isCompact =
    (toast.kind === "success" || toast.kind === "info") &&
    !toast.action &&
    toast.message.length <= 24;

  if (isCompact) {
    return (
      <output
        aria-live="polite"
        data-testid="toast"
        className="pointer-events-none fixed bottom-3 left-1/2 z-50 block w-max max-w-[calc(100%-24px)] -translate-x-1/2"
      >
        <div
          className={`flex animate-toast-in items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${TOAST_SURFACE}`}
        >
          <Icon className={`h-3.5 w-3.5 shrink-0 ${iconTone.text}`} />
          <span className="truncate">{toast.message}</span>
        </div>
      </output>
    );
  }

  const isAssertive = toast.kind === "error" || toast.kind === "warning";
  const ActionIcon = toast.action?.icon ? ACTION_ICON[toast.action.icon] : null;

  const card = (
    <div
      className={`animate-toast-in rounded-2xl border p-3.5 ${TOAST_SURFACE}`}
    >
      <div className="flex items-start gap-2.5">
        <div
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${iconTone.badge}`}
        >
          <Icon className="h-4 w-4" />
        </div>

        <p className="min-w-0 flex-1 pt-0.5 text-xs leading-[1.5] font-medium text-slate-700 dark:text-slate-100">
          {toast.message}
        </p>

        <button
          type="button"
          onClick={onDismiss}
          aria-label={t("close", "Close")}
          className="-mt-0.5 -mr-1 shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700/70 dark:hover:text-slate-200"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {toast.action && (
        <div className="mt-2.5 flex justify-center">
          <button
            type="button"
            onClick={() => {
              toast.action?.onClick();
              onDismiss();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200/80 bg-sky-50 px-3.5 py-1.5 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-100 active:scale-[0.98] dark:border-sky-400/25 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25"
          >
            {ActionIcon && <ActionIcon className="h-3.5 w-3.5 shrink-0" />}
            <span>{toast.action.label}</span>
          </button>
        </div>
      )}
    </div>
  );

  const wrapperClass =
    "fixed bottom-3 left-1/2 z-50 block w-[calc(100%-24px)] max-w-[316px] -translate-x-1/2";

  if (isAssertive) {
    return (
      <div
        role="alert"
        aria-live="assertive"
        data-testid="toast"
        className={wrapperClass}
      >
        {card}
      </div>
    );
  }

  return (
    <output aria-live="polite" data-testid="toast" className={wrapperClass}>
      {card}
    </output>
  );
}
