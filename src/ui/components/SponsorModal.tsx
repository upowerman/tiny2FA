import { Coffee, X } from "lucide-react";
import { t } from "../../platform/i18n";

interface SponsorModalProps {
  onClose: () => void;
}

export function SponsorModal({ onClose }: SponsorModalProps) {
  return (
    <dialog
      open
      className="fixed inset-0 z-50 m-0 flex h-full w-full max-w-none items-center justify-center border-0 bg-slate-950/70 p-4 backdrop-blur-xs"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div
        className="w-full max-w-[240px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {/* Header aligned with extension light/dark theme */}
        <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
          <div className="flex items-center gap-2">
            <img
              src="/images/icon32.png"
              alt="Tiny2FA"
              className="h-4.5 w-4.5 rounded-md"
            />
            <span className="text-xs font-semibold tracking-tight text-slate-800 dark:text-slate-100">
              {t("sponsor_title", "Support Tiny2FA")}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-600 dark:hover:bg-slate-700/70 dark:hover:text-slate-200"
            aria-label={t("close", "Close")}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Fixed pure-white quiet-zone container for 100% scan reliability */}
        <div className="flex flex-col items-center px-3.5 pt-3 pb-3">
          <div className="rounded-xl border border-slate-200/80 bg-white p-2 shadow-xs dark:border-slate-700/60">
            <img
              src="/images/sponsor-qr.webp"
              alt={t("sponsor_title", "Support Tiny2FA")}
              className="h-36 w-36 rounded-lg object-contain"
            />
          </div>

          <div className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
            <Coffee className="h-3 w-3" />
            <span>{t("sponsor_scan_hint", "WeChat Pay · Thank you!")}</span>
          </div>

          <p className="mt-1.5 text-center text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {t(
              "sponsor_desc",
              "Tiny2FA is free, open-source, and strictly offline. If it helps you, scan with WeChat to buy me a coffee.",
            )}
          </p>
        </div>
      </div>
    </dialog>
  );
}
