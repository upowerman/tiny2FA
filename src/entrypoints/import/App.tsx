import jsQR from "jsqr";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileJson,
  ImageUp,
  Lock,
  RotateCcw,
  TextQuote,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  decryptV4Backup,
  parseBackupInput,
  parseOtpAuthLines,
} from "../../core/backup";
import type {
  EncryptedBackupPayload,
  OtpAccount,
  VaultSessionKey,
} from "../../core/types";
import { t } from "../../platform/i18n";
import { sendRuntimeMessage } from "../../platform/messages";
import {
  getSessionKey,
  getVaultKey,
  importAccountsIntoVault,
  onSessionKeyChanged,
} from "../../platform/storage";
import { useStoredThemeSync } from "../../ui/lib/useThemeSync";

type ImportTab = "file" | "qr" | "text";

interface ImportResultState {
  kind: "success" | "partial";
  accounts: OtpAccount[];
  failedCount: number;
}

const MAX_PREVIEW_ACCOUNTS = 6;
const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024;
const MAX_QR_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_QR_DECODE_DIMENSION = 1600;

function tryDecodeQrAtSize(
  img: HTMLImageElement,
  targetWidth: number,
  targetHeight: number,
): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return null;
  }
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
  const decoded = jsQR(imageData.data, targetWidth, targetHeight);
  if (
    decoded?.data &&
    (/^otpauth:\/\//i.test(decoded.data) ||
      /^otpauth-migration:\/\//i.test(decoded.data))
  ) {
    return decoded.data;
  }
  return null;
}

async function decodeQrImageFile(file: File): Promise<string | null> {
  if (file.size > MAX_QR_IMAGE_BYTES) {
    return null;
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const maxDim = Math.max(w, h);
        const scale =
          maxDim > MAX_QR_DECODE_DIMENSION
            ? MAX_QR_DECODE_DIMENSION / maxDim
            : 1;
        const scaledW = Math.max(1, Math.round(w * scale));
        const scaledH = Math.max(1, Math.round(h * scale));

        const primary = tryDecodeQrAtSize(img, scaledW, scaledH);
        if (primary) {
          resolve(primary);
          return;
        }
        // Fallback to native resolution only if downsampling missed a dense QR
        if (scale < 1) {
          resolve(tryDecodeQrAtSize(img, w, h));
          return;
        }
        resolve(null);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.src = objectUrl;
  });
}

function formatAccountLabel(acc: OtpAccount): string {
  const issuer = acc.issuer.split("::")[0]?.trim();
  const account = acc.account.trim();
  if (issuer && account) {
    return `${issuer} (${account})`;
  }
  return issuer || account || "Account";
}

export function ImportApp() {
  const initialTab = (() => {
    const param = new URLSearchParams(window.location.search).get("tab");
    if (param === "qr" || param === "text" || param === "file") {
      return param;
    }
    return "file";
  })();

  const [tab, setTab] = useState<ImportTab>(initialTab);
  const [locked, setLocked] = useState(false);
  const [sessionKey, setSessionKey] = useState<VaultSessionKey | null>(null);
  const [ready, setReady] = useState(false);

  const [textInput, setTextInput] = useState("");
  const [pendingV4Payload, setPendingV4Payload] =
    useState<EncryptedBackupPayload | null>(null);
  const [backupPassword, setBackupPassword] = useState("");
  const [importResult, setImportResult] = useState<ImportResultState | null>(
    null,
  );
  const [errorText, setErrorText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openingTiny2fa, setOpeningTiny2fa] = useState(false);

  useStoredThemeSync();

  useEffect(() => {
    document.title = `${t("import_backup", "Import")} — Tiny2FA`;
    const refreshLockState = async () => {
      const [vaultKey, key] = await Promise.all([
        getVaultKey(),
        getSessionKey(),
      ]);
      const isLocked = Boolean(vaultKey && (!key || key.keyId !== vaultKey.id));
      setSessionKey(isLocked ? null : key);
      setLocked(isLocked);
      setReady(true);
    };
    void refreshLockState();

    const onMsg = (msg: { action?: string }) => {
      if (msg?.action === "stopImport") {
        setLocked(true);
        setSessionKey(null);
      }
    };
    chrome.runtime.onMessage.addListener(onMsg);
    const unsubscribeSession = onSessionKeyChanged(() => {
      void refreshLockState();
    });
    return () => {
      chrome.runtime.onMessage.removeListener(onMsg);
      unsubscribeSession();
    };
  }, []);

  const commitImportedAccounts = async (
    accounts: OtpAccount[],
    failedCount: number,
  ) => {
    const latestKey = (await getSessionKey()) ?? sessionKey;
    await importAccountsIntoVault(accounts, latestKey);
    setImportResult({
      kind: failedCount > 0 ? "partial" : "success",
      accounts,
      failedCount,
    });
    setErrorText(null);
    setPendingV4Payload(null);
    setBackupPassword("");
    setTextInput("");
  };

  const handleRawBackupText = async (raw: string) => {
    setBusy(true);
    setErrorText(null);
    setImportResult(null);
    try {
      const parsed = await parseBackupInput(raw);
      if (parsed.kind === "needs_password") {
        setPendingV4Payload(parsed.payload);
        return;
      }
      if (parsed.kind === "error") {
        const message =
          parsed.reason === "unsupported_legacy_encrypted"
            ? t(
                "import_unsupported_legacy",
                "Legacy encrypted JSON backups are not supported. Please export as plaintext JSON or otpauth:// lines first.",
              )
            : t("migration_fail", "Import failed: unrecognized format.");
        setErrorText(message);
        return;
      }
      await commitImportedAccounts(parsed.accounts, parsed.failedCount);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  };

  const switchTab = (nextTab: ImportTab) => {
    setTab(nextTab);
    setPendingV4Payload(null);
    setImportResult(null);
    setErrorText(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    input.value = "";
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setErrorText(
        t("import_file_too_large", "Backup file is too large (max 5 MB)."),
      );
      return;
    }
    const text = await file.text();
    await handleRawBackupText(text);
  };

  const handleQrFilesChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const input = e.currentTarget;
    const files = Array.from(input.files ?? []);
    if (files.length === 0) {
      return;
    }
    setBusy(true);
    setErrorText(null);
    setImportResult(null);
    try {
      const decodedUris: string[] = [];
      let imageFailCount = 0;
      for (const file of files) {
        const uri = await decodeQrImageFile(file);
        if (uri) {
          decodedUris.push(uri);
        } else {
          imageFailCount++;
        }
      }
      input.value = "";
      const result = parseOtpAuthLines(decodedUris.join("\n"));
      if (result.accounts.length === 0) {
        setErrorText(t("errorqr", "No valid OTP QR codes found."));
        return;
      }
      await commitImportedAccounts(
        result.accounts,
        result.failedCount + imageFailCount,
      );
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "Import failed.");
    } finally {
      input.value = "";
      setBusy(false);
    }
  };

  const handleDecryptPending = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingV4Payload || !backupPassword) {
      return;
    }
    setBusy(true);
    setErrorText(null);
    try {
      const res = await decryptV4Backup(pendingV4Payload, backupPassword);
      if (res.kind !== "accounts") {
        setErrorText(t("phrase_wrong", "Wrong backup password."));
        return;
      }
      await commitImportedAccounts(res.accounts, res.failedCount);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleOpenTiny2fa = async () => {
    if (openingTiny2fa) {
      return;
    }
    setOpeningTiny2fa(true);
    const res = await sendRuntimeMessage({ action: "importComplete" });
    if (!res.ok) {
      setOpeningTiny2fa(false);
    }
  };

  const previewAccounts = importResult
    ? importResult.accounts.slice(0, MAX_PREVIEW_ACCOUNTS)
    : [];
  const hiddenAccountCount = importResult
    ? Math.max(0, importResult.accounts.length - previewAccounts.length)
    : 0;

  return (
    <div className="mx-auto max-w-xl p-6">
      <div className="mb-6 flex items-center gap-3">
        <img
          src="/images/icon48.png"
          alt="Tiny2FA"
          className="h-10 w-10 rounded-xl shadow-xs"
        />
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            {t("import_backup", "Import Backup")} — Tiny2FA
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t(
              "import_subtitle",
              "Supports Tiny2FA v4 encrypted JSON, plain JSON, otpauth:// URIs, and Google Authenticator migration QR images.",
            )}
          </p>
        </div>
      </div>

      {!ready ? null : locked ? (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <Lock className="h-5 w-5 shrink-0 text-amber-500" />
          <p>
            {t(
              "import_error_password",
              "Vault is locked. Please unlock Tiny2FA from the extension popup first, then reload this page.",
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              data-testid="import-tab-file"
              onClick={() => switchTab("file")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                tab === "file"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
                  : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
              }`}
            >
              <FileJson className="h-3.5 w-3.5" />
              <span>{t("import_backup_file", "Backup File")}</span>
            </button>
            <button
              type="button"
              data-testid="import-tab-qr"
              onClick={() => switchTab("qr")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                tab === "qr"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
                  : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
              }`}
            >
              <ImageUp className="h-3.5 w-3.5" />
              <span>{t("import_backup_qr", "QR Images")}</span>
            </button>
            <button
              type="button"
              data-testid="import-tab-text"
              onClick={() => switchTab("text")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                tab === "text"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
                  : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
              }`}
            >
              <TextQuote className="h-3.5 w-3.5" />
              <span>{t("import_backup_code", "Text / URIs")}</span>
            </button>
          </div>

          {importResult ? (
            <div
              data-testid="import-result-card"
              className={`rounded-xl border p-5 ${
                importResult.kind === "success"
                  ? "border-emerald-200/90 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/30"
                  : "border-amber-200/90 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/30"
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    importResult.kind === "success"
                      ? "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/60 dark:text-emerald-300"
                      : "bg-amber-100 text-amber-600 dark:bg-amber-900/60 dark:text-amber-300"
                  }`}
                >
                  {importResult.kind === "success" ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : (
                    <AlertTriangle className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {importResult.kind === "success"
                      ? t(
                          "import_success_title",
                          `Imported ${importResult.accounts.length} account(s)`,
                          String(importResult.accounts.length),
                        )
                      : t(
                          "import_partial_title",
                          `Imported ${importResult.accounts.length} account(s), ${importResult.failedCount} failed`,
                          [
                            String(importResult.accounts.length),
                            String(importResult.failedCount),
                          ],
                        )}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {importResult.kind === "success"
                      ? t(
                          "import_success_desc",
                          "Saved safely to your local vault. Open Tiny2FA to view and copy your verification codes.",
                        )
                      : t(
                          "import_partial_desc",
                          "Valid accounts were saved to your vault. You can check the failed file/entries and try again.",
                        )}
                  </p>

                  {previewAccounts.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {previewAccounts.map((acc) => (
                        <span
                          key={acc.id}
                          className="inline-flex max-w-full items-center truncate rounded-lg border border-slate-200/80 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          {formatAccountLabel(acc)}
                        </span>
                      ))}
                      {hiddenAccountCount > 0 && (
                        <span className="inline-flex items-center rounded-lg border border-slate-200/80 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                          {t(
                            "import_more_accounts",
                            `+${hiddenAccountCount} more`,
                            String(hiddenAccountCount),
                          )}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {importResult.kind === "success" ? (
                      <>
                        <button
                          type="button"
                          data-testid="btn-open-tiny2fa"
                          disabled={openingTiny2fa}
                          onClick={() => void handleOpenTiny2fa()}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>
                            {openingTiny2fa
                              ? t(
                                  "import_opening_tiny2fa",
                                  "Opening Tiny2FA...",
                                )
                              : t("import_open_tiny2fa", "Open Tiny2FA")}
                          </span>
                        </button>
                        <button
                          type="button"
                          data-testid="btn-import-more"
                          onClick={() => setImportResult(null)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <span>{t("import_more", "Import More")}</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          data-testid="btn-import-more"
                          onClick={() => setImportResult(null)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-700"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>{t("import_retry", "Try Again")}</span>
                        </button>
                        <button
                          type="button"
                          data-testid="btn-open-tiny2fa"
                          disabled={openingTiny2fa}
                          onClick={() => void handleOpenTiny2fa()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>
                            {openingTiny2fa
                              ? t(
                                  "import_opening_tiny2fa",
                                  "Opening Tiny2FA...",
                                )
                              : t("import_open_tiny2fa", "Open Tiny2FA")}
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : pendingV4Payload ? (
            <form onSubmit={handleDecryptPending} className="space-y-3 pt-2">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {t(
                  "import_decrypt_prompt",
                  "This is an encrypted Tiny2FA v4 backup. Enter its password to decrypt and import:",
                )}
              </p>
              <input
                type="password"
                value={backupPassword}
                onChange={(e) => setBackupPassword(e.target.value)}
                placeholder={t("phrase", "Backup password")}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy || !backupPassword}
                  className="flex-1 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600"
                >
                  {busy
                    ? t("import_decrypting", "Decrypting...")
                    : t("import_decrypt_submit", "Decrypt & Import")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingV4Payload(null);
                    setErrorText(null);
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
                >
                  {t("no", "Cancel")}
                </button>
              </div>
            </form>
          ) : tab === "file" ? (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 p-8 text-center transition hover:border-sky-400 dark:border-slate-700">
              <FileJson className="mb-2 h-8 w-8 text-sky-500" />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {t(
                  "import_drop_file_title",
                  "Choose a .json or .txt backup file",
                )}
              </span>
              <span className="mt-1 text-xs text-slate-400">
                {t(
                  "import_local_notice",
                  "Processed 100% locally in your browser",
                )}
              </span>
              <input
                type="file"
                accept=".json,.txt,application/json,text/plain"
                disabled={busy}
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
            </label>
          ) : tab === "qr" ? (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 p-8 text-center transition hover:border-sky-400 dark:border-slate-700">
              <ImageUp className="mb-2 h-8 w-8 text-sky-500" />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {t("import_drop_qr_title", "Select one or more QR code images")}
              </span>
              <span className="mt-1 text-xs text-slate-400">
                {t(
                  "import_drop_qr_hint",
                  "Supports standard otpauth:// and Google Authenticator migration screenshots",
                )}
              </span>
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={busy}
                onChange={(e) => void handleQrFilesChange(e)}
                className="hidden"
              />
            </label>
          ) : (
            <div className="space-y-3">
              <textarea
                rows={7}
                spellCheck={false}
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={t(
                  "import_text_placeholder",
                  "otpauth://totp/...\notpauth-migration://offline?data=...\nOr paste JSON backup text",
                )}
                className="code-font w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="button"
                disabled={busy || !textInput.trim()}
                onClick={() => void handleRawBackupText(textInput)}
                className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                {busy
                  ? t("import_importing", "Importing...")
                  : t("import_submit", "Import")}
              </button>
            </div>
          )}

          {errorText && (
            <div
              data-testid="import-error-banner"
              className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorText}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
