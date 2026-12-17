import jsQR from "jsqr";
import { FileJson, ImageUp, Lock, TextQuote } from "lucide-react";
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
import {
  getSessionKey,
  hasVaultKey,
  importAccountsIntoVault,
} from "../../platform/storage";

type ImportTab = "file" | "qr" | "text";

async function decodeQrImageFile(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(null);
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, canvas.width, canvas.height);
        if (
          decoded?.data &&
          (decoded.data.startsWith("otpauth://") ||
            decoded.data.startsWith("otpauth-migration://"))
        ) {
          resolve(decoded.data);
          return;
        }
        resolve(null);
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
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
  const [status, setStatus] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = `${t("import_backup", "Import")} — Tiny2FA`;
    void (async () => {
      const [hasKey, key] = await Promise.all([hasVaultKey(), getSessionKey()]);
      setSessionKey(key);
      setLocked(hasKey && !key);
      setReady(true);
    })();

    const onMsg = (msg: { action?: string }) => {
      if (msg?.action === "stopImport") {
        setLocked(true);
        setSessionKey(null);
      }
    };
    chrome.runtime.onMessage.addListener(onMsg);
    return () => chrome.runtime.onMessage.removeListener(onMsg);
  }, []);

  const commitImportedAccounts = async (
    accounts: OtpAccount[],
    failedCount: number,
  ) => {
    await importAccountsIntoVault(accounts, sessionKey);
    const msg =
      failedCount > 0
        ? `Imported ${accounts.length} account(s), ${failedCount} failed.`
        : `Successfully imported ${accounts.length} account(s).`;
    setStatus({ kind: "ok", text: msg });
    setPendingV4Payload(null);
    setBackupPassword("");
    setTextInput("");
  };

  const handleRawBackupText = async (raw: string) => {
    setBusy(true);
    setStatus(null);
    try {
      const parsed = await parseBackupInput(raw);
      if (parsed.kind === "needs_password") {
        setPendingV4Payload(parsed.payload);
        return;
      }
      if (parsed.kind === "error") {
        const message =
          parsed.reason === "unsupported_legacy_encrypted"
            ? "Legacy encrypted JSON backups are not supported. Please export as plaintext JSON or otpauth:// lines first."
            : t("migration_fail", "Import failed: unrecognized format.");
        setStatus({ kind: "err", text: message });
        return;
      }
      await commitImportedAccounts(parsed.accounts, parsed.failedCount);
    } catch (err) {
      setStatus({
        kind: "err",
        text: err instanceof Error ? err.message : "Import failed.",
      });
    } finally {
      setBusy(false);
    }
  };

  const switchTab = (nextTab: ImportTab) => {
    setTab(nextTab);
    setPendingV4Payload(null);
    setStatus(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    const text = await file.text();
    input.value = "";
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
    setStatus(null);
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
        setStatus({
          kind: "err",
          text: t("errorqr", "No valid OTP QR codes found."),
        });
        return;
      }
      await commitImportedAccounts(
        result.accounts,
        result.failedCount + imageFailCount,
      );
    } catch (err) {
      setStatus({
        kind: "err",
        text: err instanceof Error ? err.message : "Import failed.",
      });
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
    setStatus(null);
    try {
      const res = await decryptV4Backup(pendingV4Payload, backupPassword);
      if (res.kind !== "accounts") {
        setStatus({
          kind: "err",
          text: t("phrase_wrong", "Wrong backup password."),
        });
        return;
      }
      await commitImportedAccounts(res.accounts, res.failedCount);
    } finally {
      setBusy(false);
    }
  };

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
            Supports Tiny2FA v4 encrypted JSON, Authenticator plain JSON,
            otpauth:// URIs, and Google Authenticator migration QR images.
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

          {pendingV4Payload ? (
            <form onSubmit={handleDecryptPending} className="space-y-3 pt-2">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                This is an encrypted Tiny2FA v4 backup. Enter its password to
                decrypt and import:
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
                  {busy ? "Decrypting..." : t("ok", "Decrypt & Import")}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingV4Payload(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : tab === "file" ? (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 p-8 text-center transition hover:border-sky-400 dark:border-slate-700">
              <FileJson className="mb-2 h-8 w-8 text-sky-500" />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Choose `.json` or `.txt` backup file
              </span>
              <span className="mt-1 text-xs text-slate-400">
                Processed 100% locally in your browser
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
                Select one or more QR code images
              </span>
              <span className="mt-1 text-xs text-slate-400">
                Supports standard `otpauth://` and Google Authenticator
                `otpauth-migration://` screenshots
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
                placeholder={
                  "otpauth://totp/...\notpauth-migration://offline?data=...\nOr paste JSON backup text"
                }
                className="code-font w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="button"
                disabled={busy || !textInput.trim()}
                onClick={() => void handleRawBackupText(textInput)}
                className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                {busy ? "Importing..." : t("import_backup_code", "Import")}
              </button>
            </div>
          )}

          {status && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                status.kind === "ok"
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                  : "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
              }`}
            >
              {status.text}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
