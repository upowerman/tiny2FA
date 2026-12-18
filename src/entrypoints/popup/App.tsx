import {
  ArrowLeft,
  Check,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  ScanLine,
  Search,
  Settings,
} from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { t } from "../../platform/i18n";
import { onSessionKeyChanged } from "../../platform/storage";
import { AccountCard } from "../../ui/components/AccountCard";
import { AddAccountView } from "../../ui/components/AddAccountView";
import { BackupView } from "../../ui/components/BackupView";
import { QrModal } from "../../ui/components/QrModal";
import { SecurityView } from "../../ui/components/SecurityView";
import { SettingsView } from "../../ui/components/SettingsView";
import { Toast } from "../../ui/components/Toast";
import { UnlockView } from "../../ui/components/UnlockView";
import { triggerTabQrCapture } from "../../ui/lib/qrCapture";
import { useThemeSync } from "../../ui/lib/useThemeSync";
import { type PopupView, useVaultStore } from "../../ui/store/useVaultStore";

function getViewTitle(view: PopupView): string {
  switch (view) {
    case "add":
      return t("add_code", "Add Account");
    case "settings":
      return t("settings", "Settings");
    case "security":
      return t("security", "Security");
    case "backup":
      return t("backup", "Backup & Export");
    default:
      return t("extShortName", "Tiny2FA");
  }
}

export function App() {
  const initialized = useVaultStore((s) => s.initialized);
  const locked = useVaultStore((s) => s.locked);
  const vaultKey = useVaultStore((s) => s.vaultKey);
  const accounts = useVaultStore((s) => s.accounts);
  const settings = useVaultStore((s) => s.settings);
  const policy = useVaultStore((s) => s.policy);
  const matchedIds = useVaultStore((s) => s.matchedIds);
  const filterActive = useVaultStore((s) => s.filterActive);
  const searchQuery = useVaultStore((s) => s.searchQuery);
  const editMode = useVaultStore((s) => s.editMode);
  const view = useVaultStore((s) => s.view);
  const qrModalUri = useVaultStore((s) => s.qrModalUri);
  const qrModalLabel = useVaultStore((s) => s.qrModalLabel);
  const toast = useVaultStore((s) => s.toast);

  const init = useVaultStore((s) => s.init);
  const refreshCodes = useVaultStore((s) => s.refreshCodes);
  const lockVault = useVaultStore((s) => s.lockVault);
  const setView = useVaultStore((s) => s.setView);
  const setSearchQuery = useVaultStore((s) => s.setSearchQuery);
  const setFilterActive = useVaultStore((s) => s.setFilterActive);
  const setEditMode = useVaultStore((s) => s.setEditMode);
  const closeQrModal = useVaultStore((s) => s.closeQrModal);
  const showToast = useVaultStore((s) => s.showToast);
  const dismissToast = useVaultStore((s) => s.dismissToast);

  const searchRef = useRef<HTMLInputElement>(null);

  useThemeSync(settings.theme);

  useEffect(() => {
    document.title = t("extName", "Tiny2FA");
    void init();

    return onSessionKeyChanged((nextSessionKey) => {
      const state = useVaultStore.getState();
      if (!nextSessionKey) {
        if (state.vaultKey && !state.locked) {
          state.handleExternalLock();
        }
        return;
      }
      if (state.locked || state.sessionKey?.keyId !== nextSessionKey.keyId) {
        void state.init();
      }
    });
  }, [init]);

  useEffect(() => {
    if (!initialized || locked) {
      return;
    }
    const timer = window.setInterval(() => {
      void refreshCodes();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [initialized, locked, refreshCodes]);

  // '/' shortcut focuses search only when not typing in an input
  useEffect(() => {
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== "/" || view !== "list" || locked) {
        return;
      }
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          active.isContentEditable)
      ) {
        return;
      }
      setFilterActive(false);
      searchRef.current?.focus();
    };
    document.addEventListener("keyup", onKeyUp);
    return () => document.removeEventListener("keyup", onKeyUp);
  }, [view, locked, setFilterActive]);

  const orderedAccounts = useMemo(() => {
    const pinned = accounts.filter((a) => a.pinned);
    const unpinned = accounts.filter((a) => !a.pinned);
    return [...pinned, ...unpinned];
  }, [accounts]);

  const visibleAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orderedAccounts.filter((acc) => {
      if (filterActive && !editMode && !acc.pinned && !matchedIds.has(acc.id)) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        acc.issuer.toLowerCase().includes(q) ||
        acc.account.toLowerCase().includes(q)
      );
    });
  }, [orderedAccounts, filterActive, editMode, matchedIds, searchQuery]);

  const handleOpenAdd = () => {
    if (policy.enforcePassword && !vaultKey) {
      setView("security");
      return;
    }
    setEditMode(false);
    setView("add");
  };

  const handleScanQr = async () => {
    if (policy.enforcePassword && !vaultKey) {
      setView("security");
      return;
    }
    await triggerTabQrCapture(showToast);
  };

  const handleBack = () => {
    if (view === "security" || view === "backup") {
      setView("settings");
    } else {
      setView("list");
    }
  };

  const isPopout =
    new URLSearchParams(window.location.search).get("popup") === "true";
  const isSubView = view !== "list" && view !== "unlock";
  const compact = settings.theme === "compact";
  const showFilterBanner =
    accounts.length > 0 && filterActive && !editMode && matchedIds.size > 0;
  const showSearchBar =
    accounts.length > 0 &&
    (isPopout || accounts.length >= 6 || Boolean(searchQuery));
  const showListToolbar = showFilterBanner || showSearchBar;

  return (
    <div className="relative flex h-full w-full flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Header */}
      <header className="shrink-0 border-b border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-12 w-full max-w-5xl items-center justify-between px-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            {isSubView ? (
              <button
                type="button"
                onClick={handleBack}
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label={t("back", "Back")}
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            ) : (
              <img
                src="/images/icon32.png"
                alt="Tiny2FA"
                className="h-6 w-6 rounded-md"
              />
            )}
            <h1 className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              {getViewTitle(view)}
            </h1>
          </div>

          {initialized && !locked && view === "list" && (
            <div className="flex items-center gap-0.5">
              {!editMode && (
                <>
                  <button
                    type="button"
                    data-testid="btn-scan"
                    onClick={() => void handleScanQr()}
                    className="rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-sky-600 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-sky-400"
                    title={t("add_qr", "Scan QR")}
                  >
                    <ScanLine className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    data-testid="btn-add"
                    onClick={handleOpenAdd}
                    className="rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-sky-600 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-sky-400"
                    title={t("add_code", "Add Account")}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                  {vaultKey && (
                    <button
                      type="button"
                      data-testid="btn-lock"
                      onClick={() => void lockVault()}
                      className="rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-amber-600 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-amber-400"
                      title={t("lock", "Lock")}
                    >
                      <Lock className="h-4 w-4" />
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                data-testid="btn-edit"
                onClick={() => setEditMode(!editMode)}
                className={`rounded-lg p-1.5 transition ${
                  editMode
                    ? "bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
                title={t("edit", "Edit")}
              >
                {editMode ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Pencil className="h-4 w-4" />
                )}
              </button>

              {!editMode && (
                <button
                  type="button"
                  data-testid="btn-settings"
                  onClick={() => setView("settings")}
                  className="rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  title={t("settings", "Settings")}
                >
                  <Settings className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      {!initialized ? (
        <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
          {t("loading", "Loading...")}
        </div>
      ) : view === "unlock" ||
        view === "add" ||
        view === "settings" ||
        view === "security" ||
        view === "backup" ? (
        <div className="mx-auto flex w-full max-w-lg flex-1 flex-col overflow-hidden">
          {view === "unlock" ? (
            <UnlockView />
          ) : view === "add" ? (
            <AddAccountView />
          ) : view === "settings" ? (
            <SettingsView />
          ) : view === "security" ? (
            <SecurityView />
          ) : (
            <BackupView />
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden">
          {showListToolbar && (
            <div className="shrink-0 border-b border-slate-200/70 bg-white/70 px-3 py-2 sm:px-5 dark:border-slate-800/80 dark:bg-slate-900/50">
              <div className="mx-auto w-full max-w-5xl space-y-1.5">
                {showFilterBanner && (
                  <button
                    type="button"
                    onClick={() => setFilterActive(false)}
                    className="w-full rounded-lg bg-sky-50 px-2.5 py-1 text-center text-[11px] font-medium text-sky-700 transition hover:bg-sky-100 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-900/50"
                  >
                    {t("show_all_entries", "Show all accounts")} (
                    {accounts.length})
                  </button>
                )}

                {showSearchBar && (
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      ref={searchRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        if (filterActive) setFilterActive(false);
                      }}
                      placeholder={`${t("search", "Search")} (/)`}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          <main className="flex-1 overflow-y-auto p-3 sm:p-5">
            {visibleAccounts.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-200/70 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  <KeyRound className="h-6 w-6" />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {accounts.length === 0
                    ? t(
                        "no_entires",
                        "No accounts yet. Scan a QR code or add one.",
                      )
                    : t("no_matching_accounts", "No matching accounts.")}
                </p>
                {accounts.length === 0 && (
                  <button
                    type="button"
                    onClick={handleOpenAdd}
                    className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    {t("add_code", "Add Account")}
                  </button>
                )}
              </div>
            ) : (
              <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
                {visibleAccounts.map((acc, idx) => {
                  const prev = visibleAccounts[idx - 1];
                  const next = visibleAccounts[idx + 1];
                  return (
                    <AccountCard
                      key={acc.id}
                      account={acc}
                      compact={compact}
                      canMoveUp={Boolean(prev && prev.pinned === acc.pinned)}
                      canMoveDown={Boolean(next && next.pinned === acc.pinned)}
                    />
                  );
                })}
              </div>
            )}
          </main>
        </div>
      )}

      {/* QR Export Modal */}
      {qrModalUri && (
        <QrModal uri={qrModalUri} label={qrModalLabel} onClose={closeQrModal} />
      )}

      {/* Toast */}
      {toast && <Toast toast={toast} onDismiss={dismissToast} />}
    </div>
  );
}
