import { beforeEach, describe, expect, it } from "vitest";
import { unlockVaultWithPassword } from "../core/crypto";
import type { OtpAccount } from "../core/types";
import {
  clearSessionKey,
  getSessionKey,
  getSettings,
  getVaultKey,
  hasVaultKey,
  importAccountsIntoVault,
  loadVault,
  migrateStorageArea,
  onSessionKeyChanged,
  persistAccount,
  persistAccounts,
  removeMasterPassword,
  saveSettings,
  setMasterPassword,
  setSessionKey,
} from "./storage";

function createMemoryStorageArea() {
  let store: Record<string, unknown> = {};
  return {
    get: async (
      keys?: string | string[] | Record<string, unknown> | null,
    ): Promise<Record<string, unknown>> => {
      if (!keys) {
        return structuredClone(store);
      }
      if (typeof keys === "string") {
        return keys in store ? { [keys]: structuredClone(store[keys]) } : {};
      }
      if (Array.isArray(keys)) {
        const out: Record<string, unknown> = {};
        for (const k of keys) {
          if (k in store) {
            out[k] = structuredClone(store[k]);
          }
        }
        return out;
      }
      const out: Record<string, unknown> = {};
      for (const [k, defVal] of Object.entries(keys)) {
        out[k] = k in store ? structuredClone(store[k]) : defVal;
      }
      return out;
    },
    set: async (items: Record<string, unknown>): Promise<void> => {
      for (const [k, v] of Object.entries(items)) {
        store[k] = structuredClone(v);
      }
    },
    remove: async (keys: string | string[]): Promise<void> => {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) {
        delete store[k];
      }
    },
    clear: async (): Promise<void> => {
      store = {};
    },
    _dump: () => structuredClone(store),
  };
}

function installChromeStorageMock(managedData: Record<string, unknown> = {}) {
  const local = createMemoryStorageArea();
  const sync = createMemoryStorageArea();
  const session = createMemoryStorageArea();
  const changeListeners = new Set<
    (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => void
  >();

  const managed = {
    get: (cb: (data: Record<string, unknown>) => void) => {
      cb(structuredClone(managedData));
    },
  };

  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    writable: true,
    value: {
      runtime: { lastError: undefined },
      storage: {
        local,
        sync,
        session,
        managed,
        onChanged: {
          addListener: (
            fn: (
              changes: Record<string, chrome.storage.StorageChange>,
              areaName: string,
            ) => void,
          ) => changeListeners.add(fn),
          removeListener: (
            fn: (
              changes: Record<string, chrome.storage.StorageChange>,
              areaName: string,
            ) => void,
          ) => changeListeners.delete(fn),
        },
      },
    },
  });

  const emitChange = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ) => {
    for (const fn of changeListeners) {
      fn(changes, areaName);
    }
  };

  return { local, sync, session, emitChange };
}

const ACCOUNT_A: OtpAccount = {
  id: "11111111-1111-4111-8111-111111111111",
  type: "totp",
  issuer: "GitHub",
  account: "alice@example.com",
  secret: "JBSWY3DPEHPK3PXP",
  algorithm: "SHA1",
  digits: 6,
  period: 30,
  counter: 0,
  pinned: true,
  index: 0,
};

const ACCOUNT_B: OtpAccount = {
  id: "22222222-2222-4222-8222-222222222222",
  type: "hotp",
  issuer: "Demo",
  account: "bob@example.com",
  secret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
  algorithm: "SHA256",
  digits: 8,
  period: 30,
  counter: 5,
  pinned: false,
  index: 1,
};

describe("platform/storage (settings, vault lifecycle, fail-closed, migration)", () => {
  let mocks: ReturnType<typeof installChromeStorageMock>;

  beforeEach(() => {
    mocks = installChromeStorageMock();
  });

  it("splits local & sync settings cleanly without cross-area overwrites", async () => {
    await saveSettings({
      storageLocation: "sync",
      theme: "dark",
      autofill: true,
      autolock: 0,
      offset: 5,
    });

    const loaded = await getSettings();
    expect(loaded.storageLocation).toBe("sync");
    expect(loaded.theme).toBe("dark");
    expect(loaded.autofill).toBe(true);
    expect(loaded.autolock).toBe(0);
    expect(loaded.offset).toBe(5);

    // Partial update of a syncable field must preserve local fields (offset, storageLocation)
    await saveSettings({ smartFilter: false });
    const afterPatch = await getSettings();
    expect(afterPatch.smartFilter).toBe(false);
    expect(afterPatch.offset).toBe(5);
    expect(afterPatch.storageLocation).toBe("sync");
    expect(afterPatch.autolock).toBe(0);
  });

  it("persists, reloads, updates, and deletes plaintext accounts", async () => {
    await persistAccounts([ACCOUNT_A, ACCOUNT_B], null);
    const loaded = await loadVault(null);
    expect(loaded.locked).toBe(false);
    expect(loaded.accounts).toHaveLength(2);
    expect(loaded.accounts[0]?.issuer).toBe("GitHub");
    expect(loaded.accounts[1]?.counter).toBe(5);

    await persistAccounts([ACCOUNT_A], null, [ACCOUNT_B.id]);
    const afterDelete = await loadVault(null);
    expect(afterDelete.accounts).toHaveLength(1);
    expect(afterDelete.accounts[0]?.id).toBe(ACCOUNT_A.id);
  });

  it("enforces full master password lifecycle & fail-closed locked writes", async () => {
    await persistAccounts([ACCOUNT_A, ACCOUNT_B], null);

    // 1. Set master password
    const { keyRecord, sessionKey } = await setMasterPassword("Master#2026", [
      ACCOUNT_A,
      ACCOUNT_B,
    ]);
    await setSessionKey(sessionKey);
    expect(await hasVaultKey()).toBe(true);
    expect((await getVaultKey())?.id).toBe(keyRecord.id);
    expect(await getSessionKey()).toEqual(sessionKey);

    // Verify raw storage contains ZERO plaintext secrets
    const rawSync = JSON.stringify(mocks.sync._dump());
    expect(rawSync).not.toContain(ACCOUNT_A.secret);
    expect(rawSync).not.toContain(ACCOUNT_B.secret);

    // 2. Lock vault (clear session key)
    await clearSessionKey();
    const lockedLoad = await loadVault(null);
    expect(lockedLoad.locked).toBe(true);
    expect(lockedLoad.accounts).toHaveLength(0);

    // 3. Fail-closed: writing or importing while locked MUST throw
    await expect(persistAccounts([ACCOUNT_A], null)).rejects.toThrow(
      "Vault is locked",
    );
    await expect(importAccountsIntoVault([ACCOUNT_A], null)).rejects.toThrow(
      "locked",
    );

    // 4. Unlock with wrong vs right password
    expect(await unlockVaultWithPassword("wrong", keyRecord)).toBeNull();
    const restoredKey = await unlockVaultWithPassword("Master#2026", keyRecord);
    expect(restoredKey).not.toBeNull();
    if (!restoredKey) return;

    const unlockedLoad = await loadVault(restoredKey);
    expect(unlockedLoad.locked).toBe(false);
    expect(unlockedLoad.accounts).toHaveLength(2);
    expect(unlockedLoad.accounts[0]?.secret).toBe(ACCOUNT_A.secret);
    expect(unlockedLoad.accounts[1]?.secret).toBe(ACCOUNT_B.secret);

    // 5. Change master password -> old key removed, data re-encrypted under new key
    const changed = await setMasterPassword(
      "NewPass#999",
      unlockedLoad.accounts,
    );
    expect(changed.keyRecord.id).not.toBe(keyRecord.id);
    const oldKeyLoad = await loadVault(restoredKey);
    expect(oldKeyLoad.locked).toBe(true);
    const newKeyLoad = await loadVault(changed.sessionKey);
    expect(newKeyLoad.locked).toBe(false);
    expect(newKeyLoad.accounts).toHaveLength(2);

    // 6. Remove master password -> all keys cleared, accounts restored as plaintext
    await removeMasterPassword(newKeyLoad.accounts);
    expect(await hasVaultKey()).toBe(false);
    const plainAgain = await loadVault(null);
    expect(plainAgain.locked).toBe(false);
    expect(plainAgain.accounts).toHaveLength(2);
  });

  it("migrates accounts & vault key safely between sync and local storage", async () => {
    await persistAccounts([ACCOUNT_A], null);
    const { sessionKey } = await setMasterPassword("SyncPass!1", [ACCOUNT_A]);

    // sync -> local
    await migrateStorageArea("local");
    expect((await getSettings()).storageLocation).toBe("local");
    expect(Object.keys(mocks.sync._dump())).toHaveLength(0);

    const localLoaded = await loadVault(sessionKey);
    expect(localLoaded.locked).toBe(false);
    expect(localLoaded.accounts).toHaveLength(1);
    expect(localLoaded.accounts[0]?.secret).toBe(ACCOUNT_A.secret);

    // local -> sync
    await migrateStorageArea("sync");
    expect((await getSettings()).storageLocation).toBe("sync");
    const syncLoaded = await loadVault(sessionKey);
    expect(syncLoaded.locked).toBe(false);
    expect(syncLoaded.accounts).toHaveLength(1);
    expect(syncLoaded.accounts[0]?.secret).toBe(ACCOUNT_A.secret);
  });

  it("respects enterprise managed policies (storageArea & enforceAutolock)", async () => {
    installChromeStorageMock({
      storageArea: "local",
      enforceAutolock: 15,
    });
    const settings = await getSettings();
    expect(settings.storageLocation).toBe("local");
    expect(settings.autolock).toBe(15);
  });

  it("does not deadlock vault when an orphaned encrypted record exists", async () => {
    await persistAccounts([ACCOUNT_A], null);
    const { sessionKey } = await setMasterPassword("Master#2026", [ACCOUNT_A]);

    // Inject an orphaned encrypted record from a stale/other keyId
    await mocks.sync.set({
      "orphan-id": {
        dataType: "EncOTPStorage",
        version: 4,
        keyId: "stale-key-id",
        iv: "AAAAAAAAAAAAAAAA",
        ciphertext: "BBBBBBBBBBBBBBBB",
        index: 99,
      },
    });

    const loaded = await loadVault(sessionKey);
    expect(loaded.locked).toBe(false);
    expect(loaded.accounts).toHaveLength(1);
    expect(loaded.accounts[0]?.id).toBe(ACCOUNT_A.id);
    expect(loaded.unreadableCount).toBe(1);
  });

  it("merges concurrently stored accounts when changing or removing master password", async () => {
    await persistAccounts([ACCOUNT_A], null);
    const { sessionKey } = await setMasterPassword("Pass#1", [ACCOUNT_A]);
    await setSessionKey(sessionKey);

    // Simulate another tab importing ACCOUNT_B while popup only holds [ACCOUNT_A]
    await importAccountsIntoVault([ACCOUNT_B], sessionKey);

    const rotated = await setMasterPassword("Pass#2", [ACCOUNT_A], sessionKey);
    expect(rotated.accounts.map((a) => a.id).sort()).toEqual(
      [ACCOUNT_A.id, ACCOUNT_B.id].sort(),
    );

    const loadedAfterRotate = await loadVault(rotated.sessionKey);
    expect(loadedAfterRotate.locked).toBe(false);
    expect(loadedAfterRotate.unreadableCount).toBe(0);
    expect(loadedAfterRotate.accounts).toHaveLength(2);

    // Remove password with stale in-memory [ACCOUNT_A] must still preserve ACCOUNT_B
    const plainAccounts = await removeMasterPassword(
      [ACCOUNT_A],
      rotated.sessionKey,
    );
    expect(plainAccounts).toHaveLength(2);
    const loadedPlain = await loadVault(null);
    expect(loadedPlain.locked).toBe(false);
    expect(loadedPlain.accounts).toHaveLength(2);
  });

  it("blocks migration on conflicting destination vault key or sync quota overflow", async () => {
    await persistAccounts([ACCOUNT_A], null);
    await setMasterPassword("SyncPass#1", [ACCOUNT_A]);

    // Put a different vault key in local storage
    await mocks.local.set({
      "other-key": {
        dataType: "Key",
        version: 4,
        id: "other-key",
        kdf: "PBKDF2-SHA256",
        iterations: 600_000,
        salt: "AAAAAAAAAAAAAAAAAAAAAA==",
        verifierIv: "AAAAAAAAAAAAAAAA",
        verifierCiphertext: "BBBBBBBBBBBBBBBB",
      },
    });

    await expect(migrateStorageArea("local")).rejects.toThrow(
      "different vault key",
    );
    // Source sync storage must remain untouched
    expect((await getSettings()).storageLocation).toBe("sync");

    // Test sync quota pre-check when migrating oversized local data to sync
    await mocks.local.clear();
    await mocks.sync.clear();
    await saveSettings({ storageLocation: "local" });
    await mocks.local.set({
      huge: {
        dataType: "OTPStorage",
        hash: "huge",
        type: "totp",
        secret: "A".repeat(9000),
        index: 0,
        encrypted: false,
      },
    });

    await expect(migrateStorageArea("sync")).rejects.toThrow("quota exceeded");
    expect((await getSettings()).storageLocation).toBe("local");
  });

  it("notifies listeners via onSessionKeyChanged when session key is cleared", () => {
    const seen: Array<unknown> = [];
    const unsubscribe = onSessionKeyChanged((key) => seen.push(key));
    mocks.emitChange(
      {
        tiny2faSessionKey: {
          oldValue: { keyId: "k1", rawKeyBase64: "abc" },
          newValue: undefined,
        },
      },
      "session",
    );
    unsubscribe();
    expect(seen).toEqual([null]);
  });

  it("prioritizes syncSettings over stale local fields in sync mode and supports single-account persistAccount", async () => {
    await mocks.local.set({
      UserSettings: {
        storageLocation: "sync",
        offset: 7,
        theme: "light",
        autolock: 10,
      },
    });
    await mocks.sync.set({
      UserSettings: {
        theme: "dark",
        autolock: 45,
        smartFilter: false,
      },
    });

    const settings = await getSettings();
    expect(settings.storageLocation).toBe("sync");
    expect(settings.offset).toBe(7);
    expect(settings.theme).toBe("dark");
    expect(settings.autolock).toBe(45);
    expect(settings.smartFilter).toBe(false);

    // persistAccount updates only target account key without touching sibling records
    await persistAccounts([ACCOUNT_A, ACCOUNT_B], null);
    await persistAccount({ ...ACCOUNT_B, counter: 6 }, null);
    const loaded = await loadVault(null);
    expect(loaded.accounts.find((a) => a.id === ACCOUNT_A.id)?.issuer).toBe(
      "GitHub",
    );
    expect(loaded.accounts.find((a) => a.id === ACCOUNT_B.id)?.counter).toBe(6);
  });

  it("deduplicates identical accounts on import while preserving distinct issuer/account pairs", async () => {
    await persistAccounts([ACCOUNT_A], null);

    // Duplicate of ACCOUNT_A (even with a different id and whitespace in secret) + distinct account sharing secret
    const duplicateOfA: OtpAccount = {
      ...ACCOUNT_A,
      id: "99999999-9999-4999-8999-999999999999",
      secret: " jbswy3dp ehpk3pxp ",
    };
    const distinctIssuer: OtpAccount = {
      ...ACCOUNT_A,
      id: "88888888-8888-4888-8888-888888888888",
      issuer: "GitLab",
    };

    const combined = await importAccountsIntoVault(
      [duplicateOfA, distinctIssuer, distinctIssuer],
      null,
    );
    expect(combined).toHaveLength(2);
    expect(combined.map((a) => a.issuer).sort()).toEqual(["GitHub", "GitLab"]);
  });
});
