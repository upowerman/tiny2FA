import { ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { t } from "../../platform/i18n";
import { useStoredThemeSync } from "../../ui/lib/useThemeSync";

interface PermissionEntry {
  id: string;
  description: string;
  revocable: boolean;
}

const KNOWN_PERMISSIONS: Record<
  string,
  { i18nKey: string; fallback: string; revocable: boolean }
> = {
  activeTab: {
    i18nKey: "permission_active_tab",
    fallback:
      "Access the active tab only when you trigger QR scan or autofill.",
    revocable: false,
  },
  storage: {
    i18nKey: "permission_storage",
    fallback:
      "Store encrypted 2FA accounts and preferences locally or via browser sync.",
    revocable: false,
  },
  alarms: {
    i18nKey: "permission_alarms",
    fallback: "Schedule automatic vault lock timers.",
    revocable: false,
  },
  scripting: {
    i18nKey: "permission_scripting",
    fallback: "Inject the QR capture overlay or autofill helper on demand.",
    revocable: false,
  },
  clipboardWrite: {
    i18nKey: "permission_clipboard_write",
    fallback: "Fallback permission to copy verification codes to clipboard.",
    revocable: true,
  },
  contextMenus: {
    i18nKey: "permission_context_menus",
    fallback: "Add an optional right-click context menu entry.",
    revocable: true,
  },
};

export function PermissionsApp() {
  useStoredThemeSync();
  const [items, setItems] = useState<PermissionEntry[]>([]);

  const loadPermissions = useCallback(async () => {
    const granted = await chrome.permissions.getAll();
    const list: PermissionEntry[] = [];
    for (const id of granted.permissions ?? []) {
      const meta = KNOWN_PERMISSIONS[id];
      list.push({
        id,
        description: meta
          ? t(meta.i18nKey, meta.fallback)
          : t("permission_unknown_permission", "Optional browser permission."),
        revocable: meta ? meta.revocable : true,
      });
    }
    list.sort((a, b) => Number(a.revocable) - Number(b.revocable));
    setItems(list);
  }, []);

  useEffect(() => {
    document.title = `${t("permissions", "Permissions")} — Tiny2FA`;
    void loadPermissions();
  }, [loadPermissions]);

  const handleRevoke = async (id: string) => {
    await chrome.permissions.remove({
      permissions: [id as chrome.runtime.ManifestPermissions],
    });
    await loadPermissions();
  };

  return (
    <div className="mx-auto max-w-xl p-6">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            {t("permissions", "Permissions")} — Tiny2FA
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t(
              "permissions_subtitle",
              "Tiny2FA requests minimal permissions and zero host permissions.",
            )}
          </p>
        </div>
      </div>

      <div className="space-y-2.5">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <div className="code-font text-xs font-bold text-slate-800 dark:text-slate-100">
                {item.id}
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {item.description}
              </p>
            </div>
            {item.revocable ? (
              <button
                type="button"
                onClick={() => void handleRevoke(item.id)}
                className="shrink-0 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400"
              >
                {t("permission_revoke", "Revoke")}
              </button>
            ) : (
              <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                {t("permission_badge_required", "Required")}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
