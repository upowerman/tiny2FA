import { Lock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "../../platform/i18n";
import { useVaultStore } from "../store/useVaultStore";

export function UnlockView() {
  const unlock = useVaultStore((s) => s.unlock);
  const inputRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || submitting) {
      return;
    }
    setSubmitting(true);
    setError(false);
    try {
      const ok = await unlock(password);
      if (!ok) {
        setError(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col items-center justify-center p-6">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-sky-400 shadow-md dark:bg-slate-800">
        <Lock className="h-6 w-6" />
      </div>
      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
        {t("extName", "Tiny2FA")}
      </h2>
      <p className="mt-1 text-center text-xs text-slate-500 dark:text-slate-400">
        {t("passphrase_info", "Enter password to unlock account data.")}
      </p>

      <form onSubmit={handleSubmit} className="mt-5 w-full space-y-3">
        <input
          ref={inputRef}
          type="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (error) setError(false);
          }}
          placeholder={t("phrase", "Password")}
          className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm outline-none transition dark:bg-slate-900 ${
            error
              ? "border-rose-500 focus:border-rose-500"
              : "border-slate-200 focus:border-sky-500 dark:border-slate-700"
          }`}
        />
        {error && (
          <p className="text-xs font-medium text-rose-500">
            {t("phrase_wrong", "Wrong password.")}
          </p>
        )}
        <button
          type="submit"
          disabled={submitting || !password}
          className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
        >
          {submitting ? "..." : t("unlock", "Unlock")}
        </button>
      </form>
    </div>
  );
}
