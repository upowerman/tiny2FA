import { toPlainAccountRecord } from "../core/backup";
import {
  createVaultKey,
  decryptAccount,
  encryptAccount,
  isValidPbkdf2Iterations,
} from "../core/crypto";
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
];

const SESSION_KEY_STORAGE = "tiny2faSessionKey";
const CONTENT_TAB_STORAGE = "tiny2faContentTabId";

const SYNC_QUOTA_BYTES = 102_400;
const SYNC_QUOTA_BYTES_PER_ITEM = 8_192;
const SYNC_MAX_ITEMS = 512;

function isVaultKeyRecord(value: unknown): value is VaultKeyRecord {
  if (!value || typeof value !== "object") {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    obj.dataType === "Key" &&
    obj.version === 4 &&
    obj.kdf === "PBKDF2-SHA256" &&
    isValidPbkdf2Iterations(obj.iterations) &&
    typeof obj.id === "string" &&
    obj.id.length > 0 &&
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

  const baseSettings: Partial<UserSettings> =
    storageLocation === "sync"
      ? {
          ...localSettings,
          ...syncSettings,
          storageLocation,
          ...(localSettings.offset !== undefined
            ? { offset: localSettings.offset }
            : {}),
        }
      : {
          ...localSettings,
          storageLocation,
        };

  const merged: UserSettings = {
    ...DEFAULT_USER_SETTINGS,
    ...baseSettings,
    storageLocation,
    theme: normalizeTheme(baseSettings.theme ?? DEFAULT_USER_SETTINGS.theme),
    autolock:
      typeof policy.enforceAutolock === "number" && policy.enforceAutolock > 0
        ? policy.enforceAutolock
        : typeof baseSettings.autolock === "number"
          ? Math.max(0, baseSettings.autolock)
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
  if (typeof chrome.storage.session.remove === "function") {
    await chrome.storage.session.remove(SESSION_KEY_STORAGE);
    return;
  }
  await chrome.storage.session.set({ [SESSION_KEY_STORAGE]: null });
}

export function onSessionKeyChanged(
  listener: (sessionKey: VaultSessionKey | null) => void,
): () => void {
  if (!chrome.storage?.onChanged) {
    return () => {};
  }
  const handler = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ) => {
    if (areaName !== "session" || !(SESSION_KEY_STORAGE in changes)) {
      return;
    }
    const raw = changes[SESSION_KEY_STORAGE]?.newValue as
      | VaultSessionKey
      | null
      | undefined;
    if (raw?.keyId && raw?.rawKeyBase64) {
      listener(raw);
    } else {
      listener(null);
    }
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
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
  unreadableCount: number;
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
    return { accounts: [], vaultKey, locked: true, unreadableCount: 0 };
  }

  const accounts: OtpAccount[] = [];
  let unreadableCount = 0;

  for (const [key, value] of Object.entries(all)) {
    if (key === "UserSettings" || key === "LocalStorage" || key === "key") {
      continue;
    }
    if (isVaultKeyRecord(value)) {
      continue;
    }
    if (isEncryptedAccountRecord(value)) {
      if (!sessionKey || value.keyId !== sessionKey.keyId) {
        unreadableCount++;
        continue;
      }
      const decrypted = await decryptAccount(value, sessionKey);
      if (decrypted) {
        accounts.push(decrypted);
      } else {
        unreadableCount++;
      }
    } else if (isPlainAccountRecord(value)) {
      accounts.push(normalizePlainRecordToAccount(key, value));
    }
  }

  // Fail closed when encrypted records exist without a matching vault key and no readable accounts
  if (!vaultKey && accounts.length === 0 && unreadableCount > 0) {
    return { accounts: [], vaultKey: null, locked: true, unreadableCount };
  }

  accounts.sort((a, b) => a.index - b.index);
  return { accounts, vaultKey, locked: false, unreadableCount };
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

export async function persistAccount(
  account: OtpAccount,
  sessionKey: VaultSessionKey | null,
): Promise<void> {
  const [area, vaultKey] = await Promise.all([getActiveArea(), getVaultKey()]);
  const record = await serializeForStorage(account, vaultKey, sessionKey);
  await area.set({ [account.id]: record });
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

function getAccountFingerprint(acc: OtpAccount): string {
  return [
    acc.type,
    acc.secret.replace(/\s+/g, "").toUpperCase(),
    acc.issuer.trim(),
    acc.account.trim(),
  ].join("|");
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
  const seenFingerprints = new Set(existing.map(getAccountFingerprint));
  const prepared: OtpAccount[] = [];

  for (const acc of newAccounts) {
    const fingerprint = getAccountFingerprint(acc);
    if (seenFingerprints.has(fingerprint)) {
      continue;
    }
    seenFingerprints.add(fingerprint);
    const id = existingIds.has(acc.id) ? crypto.randomUUID() : acc.id;
    existingIds.add(id);
    prepared.push({ ...acc, id });
  }

  if (prepared.length === 0) {
    return existing;
  }

  const combined = [...prepared, ...existing].map((acc, index) => ({
    ...acc,
    index,
  }));

  await persistAccounts(combined, sessionKey);
  return combined;
}

async function mergeConcurrentStorageAccounts(
  all: Record<string, unknown>,
  currentAccounts: OtpAccount[],
  currentSessionKey: VaultSessionKey | null,
): Promise<OtpAccount[]> {
  const knownIds = new Set(currentAccounts.map((a) => a.id));
  const merged: OtpAccount[] = [...currentAccounts];

  for (const [key, value] of Object.entries(all)) {
    if (key === "UserSettings" || key === "LocalStorage" || key === "key") {
      continue;
    }
    if (isVaultKeyRecord(value)) {
      continue;
    }

    let extra: OtpAccount | null = null;
    if (isEncryptedAccountRecord(value)) {
      if (currentSessionKey && value.keyId === currentSessionKey.keyId) {
        extra = await decryptAccount(value, currentSessionKey);
      }
    } else if (isPlainAccountRecord(value)) {
      extra = normalizePlainRecordToAccount(key, value);
    }

    if (extra && !knownIds.has(extra.id)) {
      knownIds.add(extra.id);
      merged.push(extra);
    }
  }

  return merged.map((acc, index) => ({ ...acc, index }));
}

export async function setMasterPassword(
  password: string,
  currentAccounts: OtpAccount[],
  currentSessionKey?: VaultSessionKey | null,
): Promise<{
  keyRecord: VaultKeyRecord;
  sessionKey: VaultSessionKey;
  accounts: OtpAccount[];
}> {
  const area = await getActiveArea();
  const all = await area.get();
  const activeSessionKey =
    currentSessionKey !== undefined ? currentSessionKey : await getSessionKey();
  const mergedAccounts = await mergeConcurrentStorageAccounts(
    all,
    currentAccounts,
    activeSessionKey,
  );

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

  for (let i = 0; i < mergedAccounts.length; i++) {
    const acc = mergedAccounts[i];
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

  return { keyRecord, sessionKey, accounts: mergedAccounts };
}

export async function removeMasterPassword(
  currentAccounts: OtpAccount[],
  currentSessionKey?: VaultSessionKey | null,
): Promise<OtpAccount[]> {
  const area = await getActiveArea();
  const all = await area.get();
  const activeSessionKey =
    currentSessionKey !== undefined ? currentSessionKey : await getSessionKey();
  const mergedAccounts = await mergeConcurrentStorageAccounts(
    all,
    currentAccounts,
    activeSessionKey,
  );

  const keyIdsToRemove: string[] = [];
  for (const [k, v] of Object.entries(all)) {
    if (isVaultKeyRecord(v) || k === "key") {
      keyIdsToRemove.push(k);
    }
  }

  const payload: Record<string, PlainAccountRecord> = {};
  for (let i = 0; i < mergedAccounts.length; i++) {
    const acc = mergedAccounts[i];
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

  return mergedAccounts;
}

function estimateSyncBytes(key: string, value: unknown): number {
  const encoder = new TextEncoder();
  return (
    encoder.encode(key).byteLength +
    encoder.encode(JSON.stringify(value)).byteLength
  );
}

function assertSyncQuota(entries: Record<string, unknown>): void {
  const keys = Object.keys(entries);
  if (keys.length > SYNC_MAX_ITEMS) {
    throw new Error(
      `Sync storage item limit exceeded (${keys.length}/${SYNC_MAX_ITEMS})`,
    );
  }
  let totalBytes = 0;
  for (const [key, value] of Object.entries(entries)) {
    const itemBytes = estimateSyncBytes(key, value);
    if (itemBytes > SYNC_QUOTA_BYTES_PER_ITEM) {
      throw new Error(`Sync storage item quota exceeded for key: ${key}`);
    }
    totalBytes += itemBytes;
  }
  if (totalBytes > SYNC_QUOTA_BYTES) {
    throw new Error(
      `Sync storage total quota exceeded (${totalBytes}/${SYNC_QUOTA_BYTES} bytes)`,
    );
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

  const [sourceData, targetData] = await Promise.all([
    fromArea.get(),
    toArea.get(),
  ]);

  const dataToCopy: Record<string, unknown> = {};
  let sourceVaultKeyId: string | null = null;
  for (const [key, value] of Object.entries(sourceData)) {
    if (key === "UserSettings" || key === "LocalStorage") {
      continue;
    }
    if (isVaultKeyRecord(value)) {
      sourceVaultKeyId = value.id;
    }
    dataToCopy[key] = value;
  }

  // Prevent mixing two distinct vault master keys in the destination area
  if (sourceVaultKeyId) {
    for (const value of Object.values(targetData)) {
      if (isVaultKeyRecord(value) && value.id !== sourceVaultKeyId) {
        throw new Error(
          "Target storage area already contains a different vault key.",
        );
      }
    }
  }

  if (target === "sync") {
    const projectedSync: Record<string, unknown> = {
      ...targetData,
      ...dataToCopy,
      UserSettings: { ...current, storageLocation: target },
    };
    assertSyncQuota(projectedSync);
  }

  const keysToCopy = Object.keys(dataToCopy);
  if (keysToCopy.length > 0) {
    await toArea.set(dataToCopy);
    const verify = await toArea.get(keysToCopy);
    for (const key of keysToCopy) {
      if (!(key in verify) || verify[key] === undefined) {
        throw new Error(`Failed to verify migrated key: ${key}`);
      }
    }
  }

  // Switch active storage pointer BEFORE cleaning source keys so a crash cannot lose data
  await saveSettings({ ...current, storageLocation: target });

  // Remove only the keys that were migrated (and sync UserSettings when leaving sync)
  const keysToRemove =
    target === "local" ? [...keysToCopy, "UserSettings"] : keysToCopy;
  if (keysToRemove.length > 0) {
    await fromArea.remove(keysToRemove);
  }
}
