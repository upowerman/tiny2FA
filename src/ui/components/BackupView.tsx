import { Download, Lock, Upload } from "lucide-react";
import { useState } from "react";
import {
  hasNonOtpAuthAccounts,
  serializeEncryptedJsonBackup,
  serializeOtpAuthLinesBackup,
  serializePlainJsonBackup,
} from "../../core/backup";
import { t } from "../../platform/i18n";
import { useVaultStore } from "../store/useVaultStore";

function triggerDownload(content: string, filename: string): void {
  const blob = new Blob([content], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BackupView() {
  const accounts = useVaultStore((s) => s.accounts);
  const vaultKey = useVaultStore((s) => s.vaultKey);
  const sessionKey = useVaultStore((s) => s.sessionKey);
  const exportDisabled = useVaultStore((s) => Boolean(s.policy.disableExport));
  const showToast = useVaultStore((s) => s.showToast);

  const [exporting, setExporting] = useState(false);
  const hasUnsupportedForTxt = hasNonOtpAuthAccounts(accounts);

  const handleExportPlain = () => {
    if (hasUnsupportedForTxt) {
      triggerDownload(
        serializePlainJsonBackup(accounts),
        "tiny2fa-backup.json",
      );
    } else {
      triggerDownload(
        serializeOtpAuthLinesBackup(accounts),
        "tiny2fa-backup.txt",
      );
    }
    showToast(t("updateSuccess", "Exported"), "success");
  };

  const handleExportPlainJson = () => {
    triggerDownload(serializePlainJsonBackup(accounts), "tiny2fa-backup.json");
    showToast(t("updateSuccess", "Exported"), "success");
  };

  const handleExportEncrypted = async () => {
    if (!vaultKey || !sessionKey) {
      return;
    }
    setExporting(true);
    try {
      const content = await serializeEncryptedJsonBackup(
        accounts,
        vaultKey,
        sessionKey,
      );
      triggerDownload(content, "tiny2fa-encrypted-v4.json");
      showToast(t("updateSuccess", "Exported"), "success");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex-1 space-y-3 overflow-y-auto p-4">
      {!exportDisabled && (
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="leading-relaxed text-slate-600 dark:text-slate-300">
            {t(
              "backup_file_info",
              "Export your accounts to a local file for safekeeping.",
            )}
          </p>

          {!vaultKey && (
            <p className="rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
              {t(
                "export_info",
                "Warning: All backups are unencrypted unless a master password is set.",
              )}
            </p>
          )}

          {vaultKey && sessionKey && (
            <button
              type="button"
              data-testid="btn-export-v4"
              disabled={exporting || accounts.length === 0}
              onClick={() => void handleExportEncrypted()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 py-2 font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>
                {t("download_enc_backup", "Download Encrypted Backup (v4)")}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={accounts.length === 0}
            onClick={handleExportPlain}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 py-2 font-medium text-slate-700 transition hover:border-sky-400 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            <span>
              {hasUnsupportedForTxt
                ? t("download_backup", "Download JSON Backup")
                : `${t("download_backup", "Download Backup")} (.txt)`}
            </span>
          </button>

          {!hasUnsupportedForTxt && (
            <button
              type="button"
              disabled={accounts.length === 0}
              onClick={handleExportPlainJson}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 py-1.5 text-[11px] font-medium text-slate-500 transition hover:border-slate-300 hover:text-slate-700 disabled:opacity-40 dark:border-slate-800 dark:text-slate-400"
            >
              <span>
                {t(
                  "download_compatible_json",
                  "Download Compatible JSON (.json)",
                )}
              </span>
            </button>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() =>
          chrome.tabs.create({ url: chrome.runtime.getURL("/import.html") })
        }
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-700 transition hover:border-sky-400 hover:text-sky-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
      >
        <Upload className="h-3.5 w-3.5 text-sky-500" />
        <span>{t("import_backup", "Import Backup")}</span>
      </button>
    </div>
  );
}
