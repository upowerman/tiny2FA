import { toPlainAccountRecord } from "../core/backup";
import { createVaultKey, decryptAccount, encryptAccount } from "../core/crypto";
import {
  inferOtpTypeFromSecret,
  normalizeOtpAlgorithm,
  normalizeOtpType,
} from "../core/otp";
import {
  DEFAULT_USER_SETTINGS,
  type EncryptedAccountRecord,
  type ManagedPolicy,
  type OtpAccount,
  type PlainAccountRecord,
  type StorageLocation,
  type StoredAccountRecord,
  type ThemeMode,
  type UserSettings,
  type VaultKeyRecord,
  type VaultSessionKey,
} from "../core/types";

const LOCAL_SETTING_KEYS: ReadonlyArray<keyof UserSettings> = [
  "storageLocation",
  "offset",
  "lastBackupReminderDay",
];

const SESSION_KEY_STORAGE = "tiny2faSessionKey";
const CONTENT_TAB_STORAGE = "tiny2faContentTabId";

function isVaultKeyRecord(value: unknown): value is VaultKeyRecord {
  if (!value || typeof value !== "object") {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    obj.dataType === "Key" &&
    obj.version === 4 &&
    typeof obj.id === "string" &&
    typeof obj.salt === "string" &&
    typeof obj.verifierIv === "string" &&
    typeof obj.verifierCiphertext === "string"
  );
}

function isEncryptedAccountRecord(
  value: unknown,
): value is EncryptedAccountRecord {
  if (!value || typeof value !== "object") {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    obj.dataType === "EncOTPStorage" &&
    obj.version === 4 &&
    typeof obj.keyId === "string" &&
    typeof obj.iv === "string" &&
    typeof obj.ciphertext === "string"
  );
}

function isPlainAccountRecord(value: unknown): value is PlainAccountRecord {
  if (!value || typeof value !== "object") {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return typeof obj.secret === "string" && obj.encrypted !== true;
}

function normalizeTheme(theme: unknown): ThemeMode {
  if (
    theme === "system" ||
    theme === "light" ||
    theme === "dark" ||
    theme === "compact"
  ) {
    return theme;
  }
  if (theme === "normal" || theme === "simple" || theme === "flat") {
    return "light";
  }
  return "system";
}

export async function getManagedPolicy(): Promise<ManagedPolicy> {
  const fetchManaged = new Promise<ManagedPolicy>((resolve) => {
    if (!chrome.storage?.managed) {
      resolve({});
      return;
    }
    chrome.storage.managed.get((data: Record<string, unknown>) => {
      if (chrome.runtime.lastError || !data) {
        resolve({});
        return;
      }
      resolve(data as ManagedPolicy);
    });
  });

  const timeout = new Promise<ManagedPolicy>((resolve) => {
    setTimeout(() => resolve({}), 100);
  });

  return Promise.race([fetchManaged, timeout]);
}

export async function getSettings(): Promise<UserSettings> {
  const policy = await getManagedPolicy();
  const localWrap = await chrome.storage.local.get("UserSettings");
  const localSettings =
    (localWrap.UserSettings as Partial<UserSettings> | undefined) ?? {};

  let storageLocation: StorageLocation =
    policy.storageArea === "local" || policy.storageArea === "sync"
      ? policy.storageArea
      : localSettings.storageLocation === "local" ||
          localSettings.storageLocation === "sync"
        ? localSettings.storageLocation
        : "sync";

  // Auto-detect storage area on fresh upgrade if local has entries and sync is empty
  if (!policy.storageArea && !localSettings.storageLocation) {
    const [allLocal, allSync] = await Promise.all([
      chrome.storage.local.get(),
      chrome.storage.sync.get(),
    ]);
    const localCount = Object.keys(allLocal).filter(
      (k) => k !== "UserSettings" && k !== "LocalStorage",
    ).length;
    const syncCount = Object.keys(allSync).filter(
      (k) => k !== "UserSettings",
    ).length;
    if (localCount > 0 && syncCount === 0) {
      storageLocation = "local";
    }
  }

  let syncSettings: Partial<UserSettings> = {};
  if (storageLocation === "sync") {
    const syncWrap = await chrome.storage.sync.get("UserSettings");
    syncSettings =
      (syncWrap.UserSettings as Partial<UserSettings> | undefined) ?? {};
  }

  const merged: UserSettings = {
    ...DEFAULT_USER_SETTINGS,
    ...syncSettings,
    ...localSettings,
    storageLocation,
    theme: normalizeTheme(
      localSettings.theme ?? syncSettings.theme ?? DEFAULT_USER_SETTINGS.theme,
    ),
    autolock:
      typeof policy.enforceAutolock === "number" && policy.enforceAutolock > 0
        ? policy.enforceAutolock
        : typeof (syncSettings.autolock ?? localSettings.autolock) === "number"
          ? Number(syncSettings.autolock ?? localSettings.autolock)
          : DEFAULT_USER_SETTINGS.autolock,
  };

  return merged;
}

export async function saveSettings(
  patch: Partial<UserSettings>,
): Promise<UserSettings> {
  const current = await getSettings();
  const next: UserSettings = { ...current, ...patch };

  if (next.storageLocation === "local") {
    await chrome.storage.local.set({ UserSettings: next });
    return next;
  }

  const localPart: Partial<UserSettings> = {};
  const syncPart: Partial<UserSettings> = {};

  for (const [key, value] of Object.entries(next) as Array<
    [keyof UserSettings, UserSettings[keyof UserSettings]]
  >) {
    if (value === undefined) {
      continue;
    }
    if (LOCAL_SETTING_KEYS.includes(key)) {
      (localPart as Record<string, unknown>)[key] = value;
    } else {
      (syncPart as Record<string, unknown>)[key] = value;
    }
  }

  await Promise.all([
    chrome.storage.local.set({ UserSettings: localPart }),
    chrome.storage.sync.set({ UserSettings: syncPart }),
  ]);

  return next;
}

export async function getSessionKey(): Promise<VaultSessionKey | null> {
  const data = await chrome.storage.session.get(SESSION_KEY_STORAGE);
  const raw = data[SESSION_KEY_STORAGE] as VaultSessionKey | null | undefined;
  if (raw?.keyId && raw?.rawKeyBase64) {
    return raw;
  }
  return null;
}

export async function setSessionKey(
  sessionKey: VaultSessionKey,
): Promise<void> {
  await chrome.storage.session.set({ [SESSION_KEY_STORAGE]: sessionKey });
}

export async function clearSessionKey(): Promise<void> {
  await chrome.storage.session.set({ [SESSION_KEY_STORAGE]: null });
}

export async function getStoredContentTabId(): Promise<number | undefined> {
  const data = await chrome.storage.session.get(CONTENT_TAB_STORAGE);
  return typeof data[CONTENT_TAB_STORAGE] === "number"
    ? data[CONTENT_TAB_STORAGE]
    : undefined;
}

export async function setStoredContentTabId(
  tabId: number | null,
): Promise<void> {
  await chrome.storage.session.set({ [CONTENT_TAB_STORAGE]: tabId });
}

async function getActiveArea(): Promise<chrome.storage.StorageArea> {
  const settings = await getSettings();
  return settings.storageLocation === "local"
    ? chrome.storage.local
    : chrome.storage.sync;
}

export async function getVaultKey(): Promise<VaultKeyRecord | null> {
  const area = await getActiveArea();
  const all = await area.get();
  for (const value of Object.values(all)) {
    if (isVaultKeyRecord(value)) {
      return value;
    }
  }
  return null;
}

export async function hasVaultKey(): Promise<boolean> {
  return (await getVaultKey()) !== null;
}

function normalizePlainRecordToAccount(
  id: string,
  rec: PlainAccountRecord,
): OtpAccount {
  const inferred = inferOtpTypeFromSecret(
    rec.secret,
    normalizeOtpType(rec.type),
  );
  return {
    id: rec.hash || id,
    type: inferred.type,
    issuer: rec.issuer ?? "",
    account: rec.account ?? "",
    secret: inferred.secret,
    algorithm: normalizeOtpAlgorithm(rec.algorithm),
    digits: inferred.type === "battle" ? 8 : Number(rec.digits ?? 6) || 6,
    period:
      inferred.type === "totp" || inferred.type === "hex"
        ? Number(rec.period ?? 30) || 30
        : 30,
    counter: Number(rec.counter ?? 0) || 0,
    pinned: Boolean(rec.pinned),
    index: typeof rec.index === "number" ? rec.index : 0,
  };
}

export async function loadVault(sessionKey: VaultSessionKey | null): Promise<{
  accounts: OtpAccount[];
  vaultKey: VaultKeyRecord | null;
  locked: boolean;
}> {
  const area = await getActiveArea();
  const all = await area.get();

  let vaultKey: VaultKeyRecord | null = null;
  for (const value of Object.values(all)) {
    if (isVaultKeyRecord(value)) {
      vaultKey = value;
      break;
    }
  }

  if (vaultKey && (!sessionKey || sessionKey.keyId !== vaultKey.id)) {
    return { accounts: [], vaultKey, locked: true };
  }

  const accounts: OtpAccount[] = [];
  for (const [key, value] of Object.entries(all)) {
    if (key === "UserSettings" || key === "LocalStorage" || key === "key") {
      continue;
    }
    if (isVaultKeyRecord(value)) {
      continue;
    }
    if (isEncryptedAccountRecord(value)) {
      if (!sessionKey || value.keyId !== sessionKey.keyId) {
        return { accounts: [], vaultKey, locked: true };
      }
      const decrypted = await decryptAccount(value, sessionKey);
      if (decrypted) {
        accounts.push(decrypted);
      }
    } else if (isPlainAccountRecord(value)) {
      accounts.push(normalizePlainRecordToAccount(key, value));
    }
  }

  accounts.sort((a, b) => a.index - b.index);
  return { accounts, vaultKey, locked: false };
}

async function serializeForStorage(
  account: OtpAccount,
  vaultKey: VaultKeyRecord | null,
  sessionKey: VaultSessionKey | null,
): Promise<StoredAccountRecord> {
  if (vaultKey) {
    if (!sessionKey || sessionKey.keyId !== vaultKey.id) {
      throw new Error("Vault is locked: refusing to write plaintext account.");
    }
    return encryptAccount(account, sessionKey);
  }
  return toPlainAccountRecord(account);
}

export async function persistAccounts(
  accounts: OtpAccount[],
  sessionKey: VaultSessionKey | null,
  removedIds: string[] = [],
): Promise<void> {
  const area = await getActiveArea();
  const vaultKey = await getVaultKey();

  const payload: Record<string, StoredAccountRecord> = {};
  for (let i = 0; i < accounts.length; i++) {
    const account = accounts[i];
    if (!account) {
      continue;
    }
    const normalized: OtpAccount = { ...account, index: i };
    payload[normalized.id] = await serializeForStorage(
      normalized,
      vaultKey,
      sessionKey,
    );
  }

  if (Object.keys(payload).length > 0) {
    await area.set(payload);
  }
  if (removedIds.length > 0) {
    await area.remove(removedIds);
  }
}

export async function importAccountsIntoVault(
  newAccounts: OtpAccount[],
  sessionKey: VaultSessionKey | null,
): Promise<OtpAccount[]> {
  const { accounts: existing, locked } = await loadVault(sessionKey);
  if (locked) {
    throw new Error("Cannot import accounts while vault is locked.");
  }

  const existingIds = new Set(existing.map((a) => a.id));
  const prepared = newAccounts.map((acc) => ({
    ...acc,
    id: existingIds.has(acc.id) ? crypto.randomUUID() : acc.id,
  }));

  const combined = [...prepared, ...existing].map((acc, index) => ({
    ...acc,
    index,
  }));

  await persistAccounts(combined, sessionKey);
  return combined;
}

export async function setMasterPassword(
  password: string,
  currentAccounts: OtpAccount[],
): Promise<{ keyRecord: VaultKeyRecord; sessionKey: VaultSessionKey }> {
  const area = await getActiveArea();
  const all = await area.get();
  const oldKeyIds: string[] = [];
  for (const [k, v] of Object.entries(all)) {
    if (isVaultKeyRecord(v) || k === "key") {
      oldKeyIds.push(k);
    }
  }

  const { keyRecord, sessionKey } = await createVaultKey(password);
  const payload: Record<string, unknown> = {
    [keyRecord.id]: keyRecord,
  };

  for (let i = 0; i < currentAccounts.length; i++) {
    const acc = currentAccounts[i];
    if (!acc) {
      continue;
    }
    const normalized: OtpAccount = { ...acc, index: i };
    payload[normalized.id] = await encryptAccount(normalized, sessionKey);
  }

  await area.set(payload);
  if (oldKeyIds.length > 0) {
    await area.remove(oldKeyIds);
  }

  return { keyRecord, sessionKey };
}

export async function removeMasterPassword(
  currentAccounts: OtpAccount[],
): Promise<void> {
  const area = await getActiveArea();
  const all = await area.get();
  const keyIdsToRemove: string[] = [];
  for (const [k, v] of Object.entries(all)) {
    if (isVaultKeyRecord(v) || k === "key") {
      keyIdsToRemove.push(k);
    }
  }

  const payload: Record<string, PlainAccountRecord> = {};
  for (let i = 0; i < currentAccounts.length; i++) {
    const acc = currentAccounts[i];
    if (!acc) {
      continue;
    }
    payload[acc.id] = toPlainAccountRecord({ ...acc, index: i });
  }

  if (Object.keys(payload).length > 0) {
    await area.set(payload);
  }
  if (keyIdsToRemove.length > 0) {
    await area.remove(keyIdsToRemove);
  }
}

export async function migrateStorageArea(
  target: StorageLocation,
): Promise<void> {
  const current = await getSettings();
  if (current.storageLocation === target) {
    return;
  }

  const fromArea =
    current.storageLocation === "local"
      ? chrome.storage.local
      : chrome.storage.sync;
  const toArea =
    target === "local" ? chrome.storage.local : chrome.storage.sync;

  const sourceData = await fromArea.get();
  const dataToCopy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(sourceData)) {
    if (key === "UserSettings" || key === "LocalStorage") {
      continue;
    }
    dataToCopy[key] = value;
  }

  const keysToCopy = Object.keys(dataToCopy);
  if (keysToCopy.length > 0) {
    await toArea.set(dataToCopy);
    const verify = await toArea.get(keysToCopy);
    for (const key of keysToCopy) {
      if (!(key in verify)) {
        throw new Error(`Failed to verify migrated key: ${key}`);
      }
    }
  }

  await fromArea.clear();
  await saveSettings({ ...current, storageLocation: target });
}
