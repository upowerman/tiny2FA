import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { t } from "../../platform/i18n";
import { useVaultStore } from "../store/useVaultStore";

export function SecurityView() {
  const vaultKey = useVaultStore((s) => s.vaultKey);
  const enforcePassword = useVaultStore((s) =>
    Boolean(s.policy.enforcePassword),
  );
  const changePassword = useVaultStore((s) => s.changePassword);
  const clearPassword = useVaultStore((s) => s.clearPassword);
  const showToast = useVaultStore((s) => s.showToast);

  const [currentPhrase, setCurrentPhrase] = useState("");
  const [newPhrase, setNewPhrase] = useState("");
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPhrase) {
      return;
    }
    if (newPhrase !== confirmPhrase) {
      setError(t("phrase_not_match", "Passwords do not match."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await changePassword(currentPhrase, newPhrase);
      if (!res.ok) {
        setError(
          res.error === "wrong_password"
            ? t("phrase_wrong", "Wrong current password.")
            : res.error || t("updateFailure", "Failed."),
        );
        return;
      }
      showToast(t("updateSuccess", "Password updated"), "success");
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await clearPassword(currentPhrase);
      if (!res.ok) {
        setError(t("phrase_wrong", "Wrong current password."));
        return;
      }
      showToast(t("updateSuccess", "Password removed"), "success");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 space-y-3 overflow-y-auto p-4">
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        {vaultKey ? (
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
        ) : (
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
        )}
        <p className="leading-relaxed">
          {t(
            "security_warning",
            "Encrypted locally with PBKDF2-SHA256 (600,000 iterations) + AES-256-GCM. If forgotten, your data cannot be recovered.",
          )}
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
      >
        {vaultKey && (
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t("current_phrase", "Current Password")}
            </span>
            <input
              type="password"
              value={currentPhrase}
              onChange={(e) => setCurrentPhrase(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
        )}

        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t("phrase", "New Password")}
          </span>
          <input
            type="password"
            value={newPhrase}
            onChange={(e) => setNewPhrase(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t("confirm_phrase", "Confirm Password")}
          </span>
          <input
            type="password"
            value={confirmPhrase}
            onChange={(e) => setConfirmPhrase(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800"
          />
        </label>

        {error && <p className="text-xs font-medium text-rose-500">{error}</p>}

        <div className="flex gap-2 pt-1">
          <button
            type="submit"
            disabled={busy || !newPhrase}
            className="flex-1 rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            {busy ? "..." : t("save", "Save")}
          </button>
          {vaultKey && !enforcePassword && (
            <button
              type="button"
              data-testid="btn-remove-password"
              disabled={busy}
              onClick={() => void handleRemove()}
              className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              {t("remove", "Remove")}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
