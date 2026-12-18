import { create } from "zustand";
import { unlockVaultWithPassword } from "../../core/crypto";
import { extractSiteContext, matchAccountsForSite } from "../../core/domain";
import {
  generateOtpCode,
  getRemainingSeconds,
  isCounterBased,
} from "../../core/otp";
import {
  DEFAULT_USER_SETTINGS,
  type ManagedPolicy,
  type OtpAccount,
  type SiteContext,
  type StorageLocation,
  type UserSettings,
  type VaultKeyRecord,
  type VaultSessionKey,
} from "../../core/types";
import { sendRuntimeMessage } from "../../platform/messages";
import {
  getManagedPolicy,
  getSessionKey,
  getSettings,
  loadVault,
  migrateStorageArea,
  persistAccount,
  persistAccounts,
  removeMasterPassword,
  saveSettings,
  setMasterPassword,
} from "../../platform/storage";
import { getCurrentTab } from "../../platform/tabs";

export type PopupView =
  | "list"
  | "unlock"
  | "add"
  | "settings"
  | "security"
  | "backup";

export type ToastKind = "success" | "warning" | "error" | "info";

export type ToastActionIcon = "import-qr";

export interface ToastAction {
  label: string;
  onClick: () => void;
  icon?: ToastActionIcon;
}

export interface ToastState {
  message: string;
  kind: ToastKind;
  action?: ToastAction;
}

interface VaultStoreState {
  initialized: boolean;
  locked: boolean;
  vaultKey: VaultKeyRecord | null;
  sessionKey: VaultSessionKey | null;
  accounts: OtpAccount[];
  codes: Record<string, string>;
  remaining: Record<string, number>;
  settings: UserSettings;
  policy: ManagedPolicy;
  siteContext: SiteContext;
  matchedIds: Set<string>;
  filterActive: boolean;
  searchQuery: string;
  editMode: boolean;
  view: PopupView;
  qrModalUri: string | null;
  qrModalLabel: string;
  toast: ToastState | null;
  hotpCooldown: Record<string, boolean>;

  init: () => Promise<void>;
  refreshCodes: () => Promise<void>;
  unlock: (password: string) => Promise<boolean>;
  lockVault: () => Promise<void>;
  handleExternalLock: () => void;
  addAccount: (account: OtpAccount) => Promise<void>;
  updateAccount: (id: string, patch: Partial<OtpAccount>) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;
  togglePin: (id: string) => Promise<void>;
  moveAccount: (id: string, direction: "up" | "down") => Promise<void>;
  nextHotpCode: (id: string) => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  switchStorageLocation: (target: StorageLocation) => Promise<void>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  clearPassword: (
    currentPassword: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  setView: (view: PopupView) => void;
  setSearchQuery: (q: string) => void;
  setFilterActive: (active: boolean) => void;
  setEditMode: (editing: boolean) => void;
  openQrModal: (uri: string, label: string) => void;
  closeQrModal: () => void;
  showToast: (message: string, kind?: ToastKind, action?: ToastAction) => void;
  dismissToast: () => void;
}

let toastTimer: number | undefined;

async function computeSiteContext(): Promise<SiteContext> {
  const params = new URLSearchParams(window.location.search);
  const urlParam = params.get("url");
  const titleParam = params.get("title");
  if (urlParam && titleParam) {
    return extractSiteContext(urlParam, titleParam);
  }
  const tab = await getCurrentTab();
  return extractSiteContext(tab?.url, tab?.title);
}

export const useVaultStore = create<VaultStoreState>((set, get) => ({
  initialized: false,
  locked: false,
  vaultKey: null,
  sessionKey: null,
  accounts: [],
  codes: {},
  remaining: {},
  settings: DEFAULT_USER_SETTINGS,
  policy: {},
  siteContext: { title: null, domainName: null, hostname: null },
  matchedIds: new Set<string>(),
  filterActive: true,
  searchQuery: "",
  editMode: false,
  view: "list",
  qrModalUri: null,
  qrModalLabel: "",
  toast: null,
  hotpCooldown: {},

  init: async () => {
    const [settings, policy, sessionKey, siteContext] = await Promise.all([
      getSettings(),
      getManagedPolicy(),
      getSessionKey(),
      computeSiteContext(),
    ]);

    const { accounts, vaultKey, locked, unreadableCount } =
      await loadVault(sessionKey);
    const matched = matchAccountsForSite(siteContext, accounts);
    const matchedIds = new Set(matched.map((a) => a.id));

    set({
      initialized: true,
      locked,
      vaultKey,
      sessionKey: locked ? null : sessionKey,
      accounts,
      settings,
      policy,
      siteContext,
      matchedIds,
      filterActive: settings.smartFilter && matchedIds.size > 0,
      view: locked ? "unlock" : get().view,
    });

    if (!locked) {
      await get().refreshCodes();
      if (unreadableCount > 0) {
        get().showToast(
          `${unreadableCount} encrypted record(s) could not be decrypted with the current key.`,
          "warning",
        );
      }
    }
  },

  refreshCodes: async () => {
    const { accounts, settings } = get();
    const nowMs = Date.now();
    const computedCodes: Record<string, string> = {};
    const nextRemaining: Record<string, number> = {};

    await Promise.all(
      accounts.map(async (account) => {
        if (isCounterBased(account.type)) {
          return;
        }
        nextRemaining[account.id] = getRemainingSeconds(
          account.period,
          nowMs,
          settings.offset,
        );
        try {
          computedCodes[account.id] = await generateOtpCode({
            type: account.type,
            secret: account.secret,
            period: account.period,
            digits: account.digits,
            algorithm: account.algorithm,
            clockOffsetSec: settings.offset,
            nowMs,
          });
        } catch {
          computedCodes[account.id] = "INVALID";
        }
      }),
    );

    set((state) => {
      if (state.locked) {
        return state;
      }
      const nextCodes: Record<string, string> = {
        ...state.codes,
        ...computedCodes,
      };
      for (const account of state.accounts) {
        if (isCounterBased(account.type) && !nextCodes[account.id]) {
          nextCodes[account.id] = "••••••";
        }
      }
      return { codes: nextCodes, remaining: nextRemaining };
    });
  },

  unlock: async (password: string) => {
    const { vaultKey, siteContext, settings } = get();
    if (!vaultKey) {
      return false;
    }
    const sessionKey = await unlockVaultWithPassword(password, vaultKey);
    if (!sessionKey) {
      return false;
    }

    await sendRuntimeMessage({ action: "cacheSessionKey", sessionKey });
    const {
      accounts,
      locked: stillLocked,
      unreadableCount,
    } = await loadVault(sessionKey);
    if (stillLocked) {
      return false;
    }
    const matched = matchAccountsForSite(siteContext, accounts);
    const matchedIds = new Set(matched.map((a) => a.id));

    set({
      locked: false,
      sessionKey,
      accounts,
      matchedIds,
      filterActive: settings.smartFilter && matchedIds.size > 0,
      view: "list",
    });

    await get().refreshCodes();
    if (unreadableCount > 0) {
      get().showToast(
        `${unreadableCount} encrypted record(s) could not be decrypted with the current key.`,
        "warning",
      );
    }
    return true;
  },

  lockVault: async () => {
    get().handleExternalLock();
    await sendRuntimeMessage({ action: "lock" });
  },

  handleExternalLock: () => {
    if (toastTimer !== undefined) {
      window.clearTimeout(toastTimer);
      toastTimer = undefined;
    }
    set({
      locked: true,
      sessionKey: null,
      accounts: [],
      codes: {},
      remaining: {},
      matchedIds: new Set(),
      editMode: false,
      qrModalUri: null,
      qrModalLabel: "",
      toast: null,
      view: "unlock",
    });
  },

  addAccount: async (account: OtpAccount) => {
    const { accounts, sessionKey, siteContext } = get();
    const next = [account, ...accounts].map((item, idx) => ({
      ...item,
      index: idx,
    }));
    await persistAccounts(next, sessionKey);
    const matched = matchAccountsForSite(siteContext, next);
    set({
      accounts: next,
      matchedIds: new Set(matched.map((a) => a.id)),
      view: "list",
      editMode: false,
    });
    await get().refreshCodes();
  },

  updateAccount: async (id: string, patch: Partial<OtpAccount>) => {
    const { accounts, sessionKey, siteContext } = get();
    const target = accounts.find((acc) => acc.id === id);
    if (!target) {
      return;
    }
    const updatedAccount = { ...target, ...patch };
    await persistAccount(updatedAccount, sessionKey);
    const next = get().accounts.map((acc) =>
      acc.id === id ? updatedAccount : acc,
    );
    const matched = matchAccountsForSite(siteContext, next);
    set({
      accounts: next,
      matchedIds: new Set(matched.map((a) => a.id)),
    });
  },

  deleteAccount: async (id: string) => {
    const { accounts, sessionKey, siteContext } = get();
    const next = accounts
      .filter((acc) => acc.id !== id)
      .map((acc, idx) => ({ ...acc, index: idx }));
    await persistAccounts(next, sessionKey, [id]);
    const matched = matchAccountsForSite(siteContext, next);
    set({
      accounts: next,
      matchedIds: new Set(matched.map((a) => a.id)),
    });
  },

  togglePin: async (id: string) => {
    const { accounts, sessionKey } = get();
    const target = accounts.find((acc) => acc.id === id);
    if (!target) {
      return;
    }
    const updatedAccount = { ...target, pinned: !target.pinned };
    await persistAccount(updatedAccount, sessionKey);
    set((state) => ({
      accounts: state.accounts.map((acc) =>
        acc.id === id ? updatedAccount : acc,
      ),
    }));
  },

  moveAccount: async (id: string, direction: "up" | "down") => {
    const { accounts, sessionKey } = get();
    const pinned = accounts.filter((a) => a.pinned);
    const unpinned = accounts.filter((a) => !a.pinned);
    const ordered = [...pinned, ...unpinned];
    const idx = ordered.findIndex((a) => a.id === id);
    if (idx === -1) {
      return;
    }
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= ordered.length) {
      return;
    }
    const currentItem = ordered[idx];
    const swapItem = ordered[targetIdx];
    if (!currentItem || !swapItem || currentItem.pinned !== swapItem.pinned) {
      return;
    }
    ordered[idx] = swapItem;
    ordered[targetIdx] = currentItem;
    const reindexed = ordered.map((item, i) => ({ ...item, index: i }));
    await persistAccounts(reindexed, sessionKey);
    set({ accounts: reindexed });
  },

  nextHotpCode: async (id: string) => {
    const { accounts, sessionKey, hotpCooldown } = get();
    if (hotpCooldown[id]) {
      return;
    }
    const account = accounts.find((a) => a.id === id);
    if (!account || !isCounterBased(account.type)) {
      return;
    }

    set((state) => ({
      hotpCooldown: { ...state.hotpCooldown, [id]: true },
    }));
    try {
      const code = await generateOtpCode({
        type: account.type,
        secret: account.secret,
        counter: account.counter,
        digits: account.digits,
        algorithm: account.algorithm,
      });
      const updatedAccount: OtpAccount = {
        ...account,
        counter: account.counter + 1,
      };
      await persistAccount(updatedAccount, sessionKey);
      set((state) => ({
        accounts: state.accounts.map((a) => (a.id === id ? updatedAccount : a)),
        codes: { ...state.codes, [id]: code },
      }));
    } finally {
      window.setTimeout(() => {
        set((state) => ({
          hotpCooldown: { ...state.hotpCooldown, [id]: false },
        }));
      }, 3000);
    }
  },

  updateSettings: async (patch: Partial<UserSettings>) => {
    set((state) => ({ settings: { ...state.settings, ...patch } }));
    const updated = await saveSettings(patch);
    set({ settings: updated });
    if (patch.autolock !== undefined) {
      await sendRuntimeMessage({ action: "resetAutolock" });
    }
    if (patch.enableContextMenu !== undefined) {
      await sendRuntimeMessage({ action: "updateContextMenu" });
    }
  },

  switchStorageLocation: async (target: StorageLocation) => {
    await migrateStorageArea(target);
    const settings = await getSettings();
    set({ settings });
  },

  changePassword: async (currentPassword: string, newPassword: string) => {
    const { vaultKey, accounts, policy, siteContext } = get();
    if (!newPassword) {
      return { ok: false, error: "empty" };
    }
    if (policy.passwordPolicy) {
      try {
        const regex = new RegExp(policy.passwordPolicy);
        if (!regex.test(newPassword)) {
          return {
            ok: false,
            error: policy.passwordPolicyHint || "policy_failed",
          };
        }
      } catch {
        // Ignore invalid managed regex
      }
    }
    let verifiedSessionKey: VaultSessionKey | null = null;
    if (vaultKey) {
      verifiedSessionKey = await unlockVaultWithPassword(
        currentPassword,
        vaultKey,
      );
      if (!verifiedSessionKey) {
        return { ok: false, error: "wrong_password" };
      }
    }

    const {
      keyRecord,
      sessionKey,
      accounts: mergedAccounts,
    } = await setMasterPassword(newPassword, accounts, verifiedSessionKey);
    await sendRuntimeMessage({ action: "cacheSessionKey", sessionKey });
    const matched = matchAccountsForSite(siteContext, mergedAccounts);
    set({
      vaultKey: keyRecord,
      sessionKey,
      accounts: mergedAccounts,
      matchedIds: new Set(matched.map((a) => a.id)),
      locked: false,
      view: "list",
    });
    return { ok: true };
  },

  clearPassword: async (currentPassword: string) => {
    const { vaultKey, accounts, policy, siteContext } = get();
    if (policy.enforcePassword) {
      return { ok: false, error: "policy_enforced" };
    }
    let verifiedSessionKey: VaultSessionKey | null = null;
    if (vaultKey) {
      verifiedSessionKey = await unlockVaultWithPassword(
        currentPassword,
        vaultKey,
      );
      if (!verifiedSessionKey) {
        return { ok: false, error: "wrong_password" };
      }
    }

    const mergedAccounts = await removeMasterPassword(
      accounts,
      verifiedSessionKey,
    );
    await sendRuntimeMessage({ action: "lock" });
    const matched = matchAccountsForSite(siteContext, mergedAccounts);
    set({
      vaultKey: null,
      sessionKey: null,
      accounts: mergedAccounts,
      matchedIds: new Set(matched.map((a) => a.id)),
      locked: false,
      view: "list",
    });
    return { ok: true };
  },

  setView: (view) => set({ view }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setFilterActive: (filterActive) => set({ filterActive }),
  setEditMode: (editMode) =>
    set((state) => ({
      editMode,
      filterActive: editMode ? false : state.filterActive,
    })),
  openQrModal: (uri, label) => set({ qrModalUri: uri, qrModalLabel: label }),
  closeQrModal: () => set({ qrModalUri: null, qrModalLabel: "" }),
  showToast: (
    message: string,
    kind: ToastKind = "info",
    action?: ToastAction,
  ) => {
    if (toastTimer !== undefined) {
      window.clearTimeout(toastTimer);
    }
    set({ toast: { message, kind, action } });
    const duration =
      kind === "warning" || kind === "error" || action ? 6000 : 2200;
    toastTimer = window.setTimeout(() => {
      toastTimer = undefined;
      set({ toast: null });
    }, duration);
  },
  dismissToast: () => {
    if (toastTimer !== undefined) {
      window.clearTimeout(toastTimer);
      toastTimer = undefined;
    }
    set({ toast: null });
  },
}));
