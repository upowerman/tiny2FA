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

const COMPACT_ICON_TONE: Record<"success" | "info", string> = {
  success: "text-emerald-400",
  info: "text-sky-400",
};

const EXPANDED_TONES: Record<
  ToastKind,
  { card: string; iconBg: string; action: string }
> = {
  error: {
    card: "border-rose-200/90 bg-white/95 text-slate-700 ring-rose-500/10 dark:border-rose-500/35 dark:bg-slate-900/95 dark:text-slate-200 dark:ring-rose-400/10",
    iconBg: "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400",
    action:
      "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25",
  },
  warning: {
    card: "border-amber-200/90 bg-white/95 text-slate-700 ring-amber-500/10 dark:border-amber-500/35 dark:bg-slate-900/95 dark:text-slate-200 dark:ring-amber-400/10",
    iconBg:
      "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400",
    action:
      "border-amber-200/90 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25",
  },
  success: {
    card: "border-emerald-200/90 bg-white/95 text-slate-700 ring-emerald-500/10 dark:border-emerald-500/35 dark:bg-slate-900/95 dark:text-slate-200 dark:ring-emerald-400/10",
    iconBg:
      "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400",
    action:
      "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25",
  },
  info: {
    card: "border-slate-200/90 bg-white/95 text-slate-700 ring-slate-900/5 dark:border-slate-700/80 dark:bg-slate-900/95 dark:text-slate-200 dark:ring-white/5",
    iconBg: "bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400",
    action:
      "border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25",
  },
};

const ACTION_ICON: Record<ToastActionIcon, typeof ImageUp> = {
  "import-qr": ImageUp,
};

export function Toast({ toast, onDismiss }: ToastProps) {
  const Icon = TOAST_ICON[toast.kind];
  const isCompact =
    (toast.kind === "success" || toast.kind === "info") &&
    !toast.action &&
    toast.message.length <= 24;

  if (isCompact) {
    const iconTone =
      toast.kind === "success"
        ? COMPACT_ICON_TONE.success
        : COMPACT_ICON_TONE.info;

    return (
      <output
        aria-live="polite"
        data-testid="toast"
        className="pointer-events-none fixed bottom-3 left-1/2 z-50 block w-max max-w-[calc(100%-24px)] -translate-x-1/2"
      >
        <div className="flex animate-toast-in items-center gap-1.5 rounded-xl border border-slate-800/80 bg-slate-900/95 px-3 py-2 text-xs font-medium text-white shadow-lg shadow-slate-900/20 backdrop-blur-sm dark:border-slate-700/80 dark:bg-slate-800/95">
          <Icon className={`h-3.5 w-3.5 shrink-0 ${iconTone}`} />
          <span className="truncate">{toast.message}</span>
        </div>
      </output>
    );
  }

  const tone = EXPANDED_TONES[toast.kind];
  const isAssertive = toast.kind === "error" || toast.kind === "warning";
  const ActionIcon = toast.action?.icon ? ACTION_ICON[toast.action.icon] : null;

  const card = (
    <div
      className={`flex animate-toast-in items-start gap-2.5 rounded-xl border p-3 shadow-lg shadow-slate-900/10 ring-1 backdrop-blur-md ${tone.card}`}
    >
      <div
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${tone.iconBg}`}
      >
        <Icon className="h-3.5 w-3.5" />
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-xs leading-relaxed font-medium">{toast.message}</p>
        {toast.action && (
          <button
            type="button"
            onClick={() => {
              toast.action?.onClick();
              onDismiss();
            }}
            className={`mt-2 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${tone.action}`}
          >
            {ActionIcon && <ActionIcon className="h-3 w-3 shrink-0" />}
            <span>{toast.action.label}</span>
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={onDismiss}
        aria-label={t("close", "Close")}
        className="-mt-0.5 -mr-1 shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
      >
        <X className="h-3.5 w-3.5" />
      </button>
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
