import {
  ArrowDown,
  ArrowUp,
  Pin,
  QrCode,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { isCounterBased } from "../../core/otp";
import { formatOtpAuthUri, supportsQrExport } from "../../core/otpauth";
import type { OtpAccount } from "../../core/types";
import { t } from "../../platform/i18n";
import { autofillCodeInCurrentTab, copyToClipboard } from "../../platform/tabs";
import { useVaultStore } from "../store/useVaultStore";

interface AccountCardProps {
  account: OtpAccount;
  compact: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
}

function formatCodeDisplay(code: string): string {
  if (/^\d{6}$/.test(code)) {
    return `${code.slice(0, 3)} ${code.slice(3)}`;
  }
  if (/^\d{8}$/.test(code)) {
    return `${code.slice(0, 4)} ${code.slice(4)}`;
  }
  return code;
}

export function AccountCard({
  account,
  compact,
  canMoveUp,
  canMoveDown,
}: AccountCardProps) {
  const code = useVaultStore((s) => s.codes[account.id] ?? "••••••");
  const remaining = useVaultStore(
    (s) => s.remaining[account.id] ?? account.period,
  );
  const editMode = useVaultStore((s) => s.editMode);
  const useAutofill = useVaultStore((s) => s.settings.autofill);
  const exportDisabled = useVaultStore((s) => Boolean(s.policy.disableExport));
  const cooldown = useVaultStore((s) => Boolean(s.hotpCooldown[account.id]));
  const togglePin = useVaultStore((s) => s.togglePin);
  const moveAccount = useVaultStore((s) => s.moveAccount);
  const updateAccount = useVaultStore((s) => s.updateAccount);
  const deleteAccount = useVaultStore((s) => s.deleteAccount);
  const nextHotpCode = useVaultStore((s) => s.nextHotpCode);
  const openQrModal = useVaultStore((s) => s.openQrModal);
  const showToast = useVaultStore((s) => s.showToast);

  const [issuerDraft, setIssuerDraft] = useState(account.issuer);
  const [accountDraft, setAccountDraft] = useState(account.account);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    setIssuerDraft(account.issuer);
    setAccountDraft(account.account);
  }, [account.issuer, account.account]);

  useEffect(() => {
    if (!editMode) {
      setConfirmingDelete(false);
    }
  }, [editMode]);

  const counterBased = isCounterBased(account.type);
  const isExpiring = !counterBased && remaining <= 5;
  const displayIssuer = account.issuer.split("::")[0] ?? account.issuer;

  const progress = counterBased
    ? 1
    : Math.max(0, Math.min(1, remaining / Math.max(1, account.period)));
  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const handleCopy = async () => {
    if (editMode || code === "INVALID" || code.includes("•")) {
      return;
    }
    if (useAutofill) {
      void autofillCodeInCurrentTab(code);
    }
    const ok = await copyToClipboard(code);
    if (ok) {
      showToast(t("copied", "Copied"), "success");
    }
  };

  const handleSaveMeta = () => {
    const nextIssuer = issuerDraft.trim();
    const nextAccount = accountDraft.trim();
    if (nextIssuer !== account.issuer || nextAccount !== account.account) {
      void updateAccount(account.id, {
        issuer: nextIssuer,
        account: nextAccount,
      });
    }
  };

  const handleShowQr = () => {
    const uri = formatOtpAuthUri(account);
    if (uri) {
      openQrModal(uri, displayIssuer || account.account);
    }
  };

  return (
    <div
      className={`group relative rounded-xl border transition-all ${
        account.pinned
          ? "border-sky-200/80 bg-sky-50/40 dark:border-sky-900/60 dark:bg-sky-950/20"
          : "border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900/80"
      } ${
        !editMode
          ? "hover:border-sky-300 hover:shadow-xs dark:hover:border-sky-700"
          : ""
      } ${compact ? "px-3 py-2" : "px-3.5 py-2.5"}`}
    >
      {editMode ? (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={issuerDraft}
              onChange={(e) => setIssuerDraft(e.target.value)}
              onBlur={handleSaveMeta}
              placeholder={t("issuer", "Issuer")}
              className="w-1/2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-800 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <input
              type="text"
              value={accountDraft}
              onChange={(e) => setAccountDraft(e.target.value)}
              onBlur={handleSaveMeta}
              placeholder={t("accountName", "Account")}
              className="w-1/2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            />
          </div>

          <div className="flex items-center justify-between pt-0.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                data-testid="btn-move-up"
                disabled={!canMoveUp}
                onClick={() => void moveAccount(account.id, "up")}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                title={t("move_up", "Move up")}
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                data-testid="btn-move-down"
                disabled={!canMoveDown}
                onClick={() => void moveAccount(account.id, "down")}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                title={t("move_down", "Move down")}
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                data-testid="btn-pin"
                onClick={() => void togglePin(account.id)}
                className={`rounded-md p-1 transition-colors ${
                  account.pinned
                    ? "bg-sky-100 text-sky-600 dark:bg-sky-900/50 dark:text-sky-400"
                    : "text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                }`}
                title={t("pin", "Pin")}
              >
                <Pin className="h-3.5 w-3.5" />
              </button>
              {!exportDisabled && supportsQrExport(account.type) && (
                <button
                  type="button"
                  data-testid="btn-show-qr"
                  onClick={handleShowQr}
                  className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  title={t("show_qr", "Show QR")}
                >
                  <QrCode className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {confirmingDelete ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="btn-delete-cancel"
                  onClick={() => setConfirmingDelete(false)}
                  className="rounded-md px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t("cancel", "Cancel")}
                </button>
                <button
                  type="button"
                  data-testid="btn-delete-confirm"
                  onClick={() => void deleteAccount(account.id)}
                  className="rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-red-700"
                >
                  {t("confirm_delete", "Delete")}
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="btn-delete"
                onClick={() => setConfirmingDelete(true)}
                className="rounded-md p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50"
                title={t("remove", "Delete")}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="min-w-0 flex-1 text-left outline-none"
          >
            <div className="flex items-center gap-1.5">
              {account.pinned && (
                <Pin className="h-3 w-3 shrink-0 text-sky-500" />
              )}
              <span className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
                {displayIssuer ||
                  account.account ||
                  t("unnamed_account", "Unnamed")}
              </span>
              {compact && displayIssuer && account.account && (
                <span className="truncate text-[11px] text-slate-400 dark:text-slate-500">
                  ({account.account})
                </span>
              )}
            </div>

            {!compact && displayIssuer && account.account && (
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {account.account}
              </div>
            )}

            <div
              className={`code-font font-bold tracking-wider ${
                compact ? "mt-0.5 text-lg" : "mt-1 text-2xl"
              } ${
                code === "INVALID"
                  ? "text-red-500"
                  : isExpiring
                    ? "text-rose-500 dark:text-rose-400"
                    : "text-slate-900 dark:text-white"
              }`}
            >
              {formatCodeDisplay(code)}
            </div>
          </button>

          <div className="flex shrink-0 flex-col items-end gap-1">
            {counterBased ? (
              <button
                type="button"
                data-testid="btn-next-hotp"
                disabled={cooldown}
                onClick={() => void nextHotpCode(account.id)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 transition hover:border-sky-400 hover:text-sky-600 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                title={t("generate_next_hotp", "Generate next HOTP code")}
              >
                <RefreshCw
                  className={`h-4 w-4 ${cooldown ? "animate-spin" : ""}`}
                />
              </button>
            ) : (
              <div className="relative flex h-8 w-8 items-center justify-center">
                <svg
                  className="h-7 w-7 -rotate-90"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <circle
                    cx="12"
                    cy="12"
                    r={radius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    className="text-slate-200 dark:text-slate-800"
                  />
                  <circle
                    cx="12"
                    cy="12"
                    r={radius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    className={`transition-all duration-300 ${
                      isExpiring
                        ? "text-rose-500"
                        : "text-sky-500 dark:text-sky-400"
                    }`}
                  />
                </svg>
                <span
                  className={`absolute text-[9px] font-semibold tabular-nums ${
                    isExpiring
                      ? "text-rose-500"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {remaining}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
