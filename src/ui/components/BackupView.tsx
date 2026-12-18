import { Download, Lock, Upload } from "lucide-react";
import { useState } from "react";
import {
  hasNonOtpAuthAccounts,
  serializeEncryptedJsonBackup,
  serializeOtpAuthLinesBackup,
  serializePlainJsonBackup,
} from "../../core/backup";
import { unlockVaultWithPassword } from "../../core/crypto";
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

type PlainExportKind = "auto" | "json";

export function BackupView() {
  const accounts = useVaultStore((s) => s.accounts);
  const vaultKey = useVaultStore((s) => s.vaultKey);
  const sessionKey = useVaultStore((s) => s.sessionKey);
  const exportDisabled = useVaultStore((s) => Boolean(s.policy.disableExport));
  const showToast = useVaultStore((s) => s.showToast);

  const [exporting, setExporting] = useState(false);
  const [pendingPlainExport, setPendingPlainExport] =
    useState<PlainExportKind | null>(null);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [confirmError, setConfirmError] = useState(false);
  const [verifyingPassword, setVerifyingPassword] = useState(false);
  const hasUnsupportedForTxt = hasNonOtpAuthAccounts(accounts);

  const executePlainDownload = (kind: PlainExportKind) => {
    if (kind === "json" || hasUnsupportedForTxt) {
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

  const requestPlainExport = (kind: PlainExportKind) => {
    if (vaultKey) {
      setPendingPlainExport(kind);
      setConfirmPassword("");
      setConfirmError(false);
      return;
    }
    executePlainDownload(kind);
  };

  const handleConfirmPlainExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultKey || !pendingPlainExport || !confirmPassword) {
      return;
    }
    setVerifyingPassword(true);
    setConfirmError(false);
    try {
      const verified = await unlockVaultWithPassword(confirmPassword, vaultKey);
      if (!verified) {
        setConfirmError(true);
        return;
      }
      const kind = pendingPlainExport;
      setPendingPlainExport(null);
      setConfirmPassword("");
      executePlainDownload(kind);
    } finally {
      setVerifyingPassword(false);
    }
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

          {pendingPlainExport ? (
            <form
              onSubmit={handleConfirmPlainExport}
              data-testid="plain-export-confirm-form"
              className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 dark:border-amber-900/50 dark:bg-amber-950/30"
            >
              <p className="text-[11px] font-medium text-amber-900 dark:text-amber-200">
                {t(
                  "plain_export_confirm_prompt",
                  "Plaintext backups expose your secret keys. Enter your master password to confirm:",
                )}
              </p>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (confirmError) setConfirmError(false);
                }}
                placeholder={t("phrase", "Password")}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900"
              />
              {confirmError && (
                <p className="text-[11px] font-medium text-rose-500">
                  {t("phrase_wrong", "Wrong password.")}
                </p>
              )}
              <div className="flex gap-1.5">
                <button
                  type="submit"
                  disabled={verifyingPassword || !confirmPassword}
                  className="flex-1 rounded-lg bg-amber-600 py-1.5 text-[11px] font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
                >
                  {verifyingPassword
                    ? "..."
                    : t("confirm_export_plain", "Export Plaintext")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingPlainExport(null);
                    setConfirmPassword("");
                    setConfirmError(false);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  {t("cancel", "Cancel")}
                </button>
              </div>
            </form>
          ) : (
            <>
              <button
                type="button"
                data-testid="btn-export-plain"
                disabled={accounts.length === 0}
                onClick={() => requestPlainExport("auto")}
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
                  data-testid="btn-export-plain-json"
                  disabled={accounts.length === 0}
                  onClick={() => requestPlainExport("json")}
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
            </>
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
