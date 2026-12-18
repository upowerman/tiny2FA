import {
  Coffee,
  Download,
  ExternalLink,
  Heart,
  KeyRound,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ThemeMode } from "../../core/types";
import { t } from "../../platform/i18n";
import { useVaultStore } from "../store/useVaultStore";
import { SponsorModal } from "./SponsorModal";

function getSafeFeedbackUrl(rawUrl?: string): string {
  const fallback = "https://github.com/upowerman/tiny2FA";
  if (!rawUrl) {
    return fallback;
  }
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : fallback;
  } catch {
    return fallback;
  }
}

export function SettingsView() {
  const settings = useVaultStore((s) => s.settings);
  const policy = useVaultStore((s) => s.policy);
  const vaultKey = useVaultStore((s) => s.vaultKey);
  const updateSettings = useVaultStore((s) => s.updateSettings);
  const switchStorageLocation = useVaultStore((s) => s.switchStorageLocation);
  const setView = useVaultStore((s) => s.setView);
  const showToast = useVaultStore((s) => s.showToast);

  const [migrating, setMigrating] = useState(false);
  const [showSponsor, setShowSponsor] = useState(false);
  const [autolockDraft, setAutolockDraft] = useState(String(settings.autolock));

  const isFirefox = navigator.userAgent.includes("Firefox");
  const isPopout =
    new URLSearchParams(window.location.search).get("popup") === "true";
  const version = chrome.runtime.getManifest()?.version || "2.0.0";

  useEffect(() => {
    setAutolockDraft(String(settings.autolock));
  }, [settings.autolock]);

  useEffect(() => {
    if (isFirefox || !settings.enableContextMenu || !chrome.permissions) {
      return;
    }
    void chrome.permissions
      .contains({ permissions: ["contextMenus"] })
      .then((granted) => {
        if (!granted) {
          void updateSettings({ enableContextMenu: false });
        }
      })
      .catch(() => {
        // Ignore if permissions check is unavailable
      });
  }, [isFirefox, settings.enableContextMenu, updateSettings]);

  const commitAutolock = () => {
    const trimmed = autolockDraft.trim();
    if (!trimmed) {
      setAutolockDraft(String(settings.autolock));
      return;
    }
    const parsed = Number(trimmed);
    const nextValue =
      Number.isFinite(parsed) && parsed >= 0
        ? Math.min(1440, Math.floor(parsed))
        : settings.autolock;
    setAutolockDraft(String(nextValue));
    if (nextValue !== settings.autolock) {
      void updateSettings({ autolock: nextValue });
    }
  };

  const handleToggleSync = async (checked: boolean) => {
    setMigrating(true);
    try {
      await switchStorageLocation(checked ? "sync" : "local");
      showToast(
        checked
          ? t("updateSuccess", "Updated")
          : t(
              "sync_disabled_notice",
              "Moved to local storage and removed synced copies.",
            ),
        "success",
      );
    } catch (err) {
      showToast(
        err instanceof Error && err.message
          ? err.message
          : t("updateFailure", "Migration failed"),
        "error",
      );
    } finally {
      setMigrating(false);
    }
  };

  const handleToggleContextMenu = async (checked: boolean) => {
    if (!checked) {
      await updateSettings({ enableContextMenu: false });
      return;
    }
    const granted = await new Promise<boolean>((resolve) => {
      chrome.permissions.request({ permissions: ["contextMenus"] }, (ok) =>
        resolve(Boolean(ok)),
      );
    });
    if (granted) {
      await updateSettings({ enableContextMenu: true });
    }
  };

  const handlePopOut = async () => {
    const popoutUrl = chrome.runtime.getURL("/popup.html?popup=true");
    try {
      const existingTabs = await chrome.tabs.query({ url: popoutUrl });
      const existingWindowId = existingTabs.find(
        (tab) => typeof tab.windowId === "number",
      )?.windowId;
      if (typeof existingWindowId === "number") {
        await chrome.windows.update(existingWindowId, { focused: true });
        window.close();
        return;
      }
    } catch {
      // Fall through to creating a new popup window
    }

    const created = await chrome.windows.create({
      url: popoutUrl,
      type: (isFirefox
        ? "detached_panel"
        : "popup") as chrome.windows.createTypeEnum,
      height: 580,
      width: 360,
      focused: true,
    });
    if (
      typeof created?.id === "number" &&
      (created.state === "fullscreen" || created.state === "maximized")
    ) {
      await chrome.windows.update(created.id, { state: "normal" });
      await chrome.windows.update(created.id, {
        width: 360,
        height: 580,
        focused: true,
      });
    }
    window.close();
  };

  return (
    <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          data-testid="btn-security"
          onClick={() => setView("security")}
          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-left text-xs font-semibold text-slate-800 transition hover:border-sky-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        >
          <KeyRound className="h-4 w-4 text-sky-500" />
          <span>{t("security", "Security")}</span>
        </button>
        <button
          type="button"
          data-testid="btn-backup"
          onClick={() => setView("backup")}
          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-left text-xs font-semibold text-slate-800 transition hover:border-sky-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        >
          <Download className="h-4 w-4 text-sky-500" />
          <span>{t("backup", "Backup")}</span>
        </button>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
          <SlidersHorizontal className="h-3.5 w-3.5 text-sky-500" />
          <span>{t("resize_popup_page", "Preferences")}</span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-slate-600 dark:text-slate-300">
            {t("theme", "Theme")}
          </span>
          <select
            value={settings.theme}
            onChange={(e) =>
              void updateSettings({ theme: e.target.value as ThemeMode })
            }
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="system">{t("theme_system", "System")}</option>
            <option value="light">{t("theme_light", "Light")}</option>
            <option value="dark">{t("theme_dark", "Dark")}</option>
            <option value="compact">{t("theme_compact", "Compact")}</option>
          </select>
        </div>

        <label className="flex items-center justify-between gap-2">
          <span className="text-slate-600 dark:text-slate-300">
            {t("browser_sync", "Browser Sync")}
          </span>
          <input
            type="checkbox"
            disabled={migrating || Boolean(policy.storageArea)}
            checked={settings.storageLocation === "sync"}
            onChange={(e) => void handleToggleSync(e.target.checked)}
            className="h-4 w-4 accent-sky-600"
          />
        </label>

        <label className="flex items-center justify-between gap-2">
          <span className="text-slate-600 dark:text-slate-300">
            {t("use_autofill", "Autofill on Click")}
          </span>
          <input
            type="checkbox"
            checked={settings.autofill}
            onChange={(e) =>
              void updateSettings({ autofill: e.target.checked })
            }
            className="h-4 w-4 accent-sky-600"
          />
        </label>

        <label className="flex items-center justify-between gap-2">
          <span className="text-slate-600 dark:text-slate-300">
            {t("smart_filter", "Smart Filter")}
          </span>
          <input
            type="checkbox"
            checked={settings.smartFilter}
            onChange={(e) =>
              void updateSettings({ smartFilter: e.target.checked })
            }
            className="h-4 w-4 accent-sky-600"
          />
        </label>

        {!isFirefox && (
          <label className="flex items-center justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-300">
              {t("enable_context_menu", "Context Menu")}
            </span>
            <input
              type="checkbox"
              checked={settings.enableContextMenu}
              onChange={(e) => void handleToggleContextMenu(e.target.checked)}
              className="h-4 w-4 accent-sky-600"
            />
          </label>
        )}

        {vaultKey && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-300">
              {t("autolock", "Auto-lock")} ({t("minutes", "min")})
            </span>
            <input
              type="number"
              min={0}
              max={1440}
              disabled={Boolean(policy.enforceAutolock)}
              value={autolockDraft}
              onChange={(e) => setAutolockDraft(e.target.value)}
              onBlur={commitAutolock}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.currentTarget.blur();
                }
              }}
              className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        )}
      </div>

      <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-2 text-xs dark:border-slate-800 dark:bg-slate-900">
        {!isPopout && (
          <button
            type="button"
            onClick={() => void handlePopOut()}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span>{t("popout", "Pop out window")}</span>
            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            chrome.tabs.create({
              url: chrome.runtime.getURL("/permissions.html"),
            })
          }
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            {t("permissions", "Permissions")}
          </span>
          <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
        </button>
        <button
          type="button"
          onClick={() =>
            chrome.tabs.create({
              url: getSafeFeedbackUrl(policy.feedbackURL),
            })
          }
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <span>{t("source", "Source Code & Feedback")}</span>
          <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
        </button>
        <button
          type="button"
          data-testid="btn-sponsor"
          onClick={() => setShowSponsor(true)}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <span className="flex items-center gap-1.5">
            <Coffee className="h-3.5 w-3.5 text-amber-500" />
            {t("sponsor_entry", "Buy the author a coffee")}
          </span>
          <Heart className="h-3.5 w-3.5 text-rose-400" />
        </button>
      </div>

      <div className="text-center text-[11px] text-slate-400">
        Tiny2FA v{version} ·{" "}
        {t("footer_tagline", "Native Web Crypto · Offline First")}
      </div>

      {showSponsor && <SponsorModal onClose={() => setShowSponsor(false)} />}
    </div>
  );
}
