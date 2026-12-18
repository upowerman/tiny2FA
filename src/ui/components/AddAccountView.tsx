import { FileUp, ImageUp, KeyRound, ScanLine } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { inferOtpTypeFromSecret, isValidSecretForType } from "../../core/otp";
import type { OtpAlgorithm, OtpType } from "../../core/types";
import { t } from "../../platform/i18n";
import { openImportTab, triggerTabQrCapture } from "../lib/qrCapture";
import { useVaultStore } from "../store/useVaultStore";

export function AddAccountView() {
  const addAccount = useVaultStore((s) => s.addAccount);
  const showToast = useVaultStore((s) => s.showToast);

  const [issuer, setIssuer] = useState("");
  const [account, setAccount] = useState("");
  const [secret, setSecret] = useState("");
  const [type, setType] = useState<OtpType>("totp");
  const [algorithm, setAlgorithm] = useState<OtpAlgorithm>("SHA1");
  const [digits, setDigits] = useState(6);
  const [period, setPeriod] = useState(30);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const issuerRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    issuerRef.current?.focus();
  }, []);

  const handleScanQr = async () => {
    await triggerTabQrCapture(showToast);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) {
      return;
    }
    const inferred = inferOtpTypeFromSecret(secret, type);
    if (
      inferred.secret.length < 8 ||
      !isValidSecretForType(inferred.secret, inferred.type)
    ) {
      setError(t("errorsecret", "Invalid secret key."));
      return;
    }

    const safePeriod =
      Number.isFinite(period) && period >= 1 && period <= 3600
        ? Math.floor(period)
        : 30;

    setSubmitting(true);
    try {
      await addAccount({
        id: crypto.randomUUID(),
        type: inferred.type,
        issuer: issuer.trim(),
        account: account.trim(),
        secret: inferred.secret,
        algorithm,
        digits: inferred.type === "battle" ? 8 : digits,
        period:
          inferred.type === "totp" || inferred.type === "hex" ? safePeriod : 30,
        counter: 0,
        pinned: false,
        index: 0,
      });
      showToast(t("updateSuccess", "Added"), "success");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("updateFailure", "Failed to add account."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex-1 space-y-4 overflow-y-auto p-4">
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => void handleScanQr()}
          className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-medium text-slate-700 transition hover:border-sky-400 hover:text-sky-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        >
          <ScanLine className="h-4 w-4 text-sky-500" />
          <span className="truncate">{t("add_qr", "Scan QR")}</span>
        </button>
        <button
          type="button"
          onClick={() => openImportTab("qr")}
          className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-medium text-slate-700 transition hover:border-sky-400 hover:text-sky-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        >
          <ImageUp className="h-4 w-4 text-sky-500" />
          <span className="truncate">
            {t("add_qr_image_short", "QR Image")}
          </span>
        </button>
        <button
          type="button"
          onClick={() => openImportTab("text")}
          className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-medium text-slate-700 transition hover:border-sky-400 hover:text-sky-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        >
          <FileUp className="h-4 w-4 text-sky-500" />
          <span className="truncate">
            {t("add_uri_file_short", "URI / File")}
          </span>
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <KeyRound className="h-3.5 w-3.5 text-sky-500" />
          <span>{t("add_secret", "Manual Entry")}</span>
        </div>

        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t("issuer", "Issuer")}
          </span>
          <input
            ref={issuerRef}
            type="text"
            value={issuer}
            onChange={(e) => setIssuer(e.target.value)}
            placeholder="GitHub / Google"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t("secret", "Secret")}
          </span>
          <input
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={secret}
            onChange={(e) => {
              setSecret(e.target.value);
              if (error) setError(null);
            }}
            placeholder="JBSW Y3DP EHPK 3PXP"
            className="code-font w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800"
          />
        </label>

        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="text-[11px] font-medium text-sky-600 hover:underline dark:text-sky-400"
        >
          {showAdvanced ? "▾ " : "▸ "}
          {t("advanced", "Advanced Options")}
        </button>

        {showAdvanced && (
          <div className="space-y-2.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t("accountName", "Account Name")}
              </span>
              <input
                type="text"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                placeholder="user@example.com"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t("type", "Type")}
                </span>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as OtpType)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="totp">
                    {t("based_on_time", "Time based")}
                  </option>
                  <option value="hotp">
                    {t("based_on_counter", "Counter based")}
                  </option>
                  <option value="battle">Battle.net</option>
                  <option value="steam">Steam</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t("algorithm", "Algorithm")}
                </span>
                <select
                  value={algorithm}
                  onChange={(e) => setAlgorithm(e.target.value as OtpAlgorithm)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="SHA1">SHA-1</option>
                  <option value="SHA256">SHA-256</option>
                  <option value="SHA512">SHA-512</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t("digits", "Digits")}
                </span>
                <select
                  value={digits}
                  onChange={(e) => setDigits(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value={6}>6</option>
                  <option value={8}>8</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t("period", "Period (s)")}
                </span>
                <input
                  type="number"
                  min={1}
                  max={3600}
                  disabled={type === "hotp"}
                  value={period}
                  onChange={(e) => setPeriod(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800"
                />
              </label>
            </div>
          </div>
        )}

        {error && <p className="text-xs font-medium text-rose-500">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
        >
          {t("add_submit", "Add Account")}
        </button>
      </form>
    </div>
  );
}
