import { X } from "lucide-react";
import QRGen from "qrcode-generator";
import { useMemo } from "react";
import { t } from "../../platform/i18n";

interface QrModalProps {
  uri: string;
  label: string;
  onClose: () => void;
}

export function QrModal({ uri, label, onClose }: QrModalProps) {
  const dataUrl = useMemo(() => {
    const qr = QRGen(0, "L");
    qr.addData(uri);
    qr.make();
    return qr.createDataURL(6, 4);
  }, [uri]);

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
        className="w-full max-w-[280px] rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <span className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
            {label || t("qr_code_title", "QR Code")}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label={t("close", "Close")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex justify-center rounded-xl bg-white p-3">
          <img
            src={dataUrl}
            alt="OTP QR Code"
            className="h-48 w-48 object-contain"
          />
        </div>
      </div>
    </dialog>
  );
}
