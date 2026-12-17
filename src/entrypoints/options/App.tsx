import { ExternalLink, Shield } from "lucide-react";
import { t } from "../../platform/i18n";
import { useStoredThemeSync } from "../../ui/lib/useThemeSync";

export function OptionsApp() {
  useStoredThemeSync();
  const version = chrome.runtime.getManifest()?.version || "2.0.0";

  return (
    <div className="space-y-4 p-5 text-xs text-slate-700 dark:text-slate-200">
      <div className="flex items-center gap-3">
        <img
          src="/images/icon48.png"
          alt="Tiny2FA"
          className="h-9 w-9 rounded-xl"
        />
        <div>
          <h1 className="text-sm font-bold text-slate-900 dark:text-white">
            {t("extName", "Tiny2FA")} v{version}
          </h1>
          <p className="text-slate-500 dark:text-slate-400">
            {t(
              "options_subtitle",
              "Pure offline 2FA extension powered by native Web Crypto API.",
            )}
          </p>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
        <Shield className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        <p className="leading-relaxed">
          {t(
            "options_security_note",
            "All secrets and encryption keys stay strictly inside your browser storage. Zero external requests, zero analytics, zero cloud OAuth.",
          )}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() =>
            chrome.tabs.create({ url: chrome.runtime.getURL("/import.html") })
          }
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 font-semibold text-white hover:bg-slate-800 dark:bg-sky-600"
        >
          <span>{t("import_backup", "Import Backup")}</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() =>
            chrome.tabs.create({
              url: chrome.runtime.getURL("/permissions.html"),
            })
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <span>{t("permissions", "Manage Permissions")}</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
