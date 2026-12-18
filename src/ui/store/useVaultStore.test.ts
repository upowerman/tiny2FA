import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OtpAccount } from "../../core/types";
import { useVaultStore } from "./useVaultStore";

function createMemoryArea() {
  let store: Record<string, unknown> = {};
  return {
    get: async (keys?: string | string[] | null) => {
      if (!keys) return structuredClone(store);
      if (typeof keys === "string") {
        return keys in store ? { [keys]: structuredClone(store[keys]) } : {};
      }
      const out: Record<string, unknown> = {};
      for (const k of keys) {
        if (k in store) out[k] = structuredClone(store[k]);
      }
      return out;
    },
    set: async (items: Record<string, unknown>) => {
      for (const [k, v] of Object.entries(items)) {
        store[k] = structuredClone(v);
      }
    },
    remove: async (keys: string | string[]) => {
      for (const k of Array.isArray(keys) ? keys : [keys]) {
        delete store[k];
      }
    },
    clear: async () => {
      store = {};
    },
  };
}

function setupBrowserMocks() {
  const local = createMemoryArea();
  const sync = createMemoryArea();
  const session = createMemoryArea();
  const runtimeMessages: unknown[] = [];

  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value: {
      location: { search: "" },
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    },
  });

  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    writable: true,
    value: {
      runtime: {
        lastError: undefined,
        sendMessage: vi.fn(async (msg: unknown) => {
          runtimeMessages.push(msg);
          const m = msg as { action?: string; sessionKey?: unknown };
          if (m.action === "cacheSessionKey") {
            await session.set({ tiny2faSessionKey: m.sessionKey });
          } else if (m.action === "lock") {
            await session.set({ tiny2faSessionKey: null });
          }
          return { ok: true };
        }),
      },
      windows: {
        getCurrent: vi.fn(async () => ({ id: 1 })),
      },
      tabs: {
        query: vi.fn(async () => [
          {
            id: 10,
            url: "https://github.com/login",
            title: "Sign in to GitHub",
          },
        ]),
      },
      storage: {
        local,
        sync,
        session,
        managed: {
          get: (cb: (data: Record<string, unknown>) => void) => cb({}),
        },
      },
    },
  });

  return { runtimeMessages };
}

describe("ui/store/useVaultStore (end-to-end state flows)", () => {
  beforeEach(() => {
    setupBrowserMocks();
    useVaultStore.setState({
      initialized: false,
      locked: false,
      vaultKey: null,
      sessionKey: null,
      accounts: [],
      codes: {},
      remaining: {},
      matchedIds: new Set(),
      filterActive: true,
      searchQuery: "",
      editMode: false,
      view: "list",
      qrModalUri: null,
      qrModalLabel: "",
      toast: null,
      hotpCooldown: {},
    });
  });

  it("handles full account CRUD, pin, reorder, smart-match, and HOTP counter", async () => {
    await useVaultStore.getState().init();
    expect(useVaultStore.getState().initialized).toBe(true);

    const gh: OtpAccount = {
      id: "11111111-1111-4111-8111-111111111111",
      type: "totp",
      issuer: "GitHub",
      account: "dev@example.com",
      secret: "JBSWY3DPEHPK3PXP",
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      counter: 0,
      pinned: false,
      index: 0,
    };

    const hotp: OtpAccount = {
      id: "22222222-2222-4222-8222-222222222222",
      type: "hotp",
      issuer: "Office",
      account: "token",
      secret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      counter: 0,
      pinned: false,
      index: 1,
    };

    await useVaultStore.getState().addAccount(gh);
    await useVaultStore.getState().addAccount(hotp);

    let state = useVaultStore.getState();
    expect(state.accounts).toHaveLength(2);
    expect(state.matchedIds.has(gh.id)).toBe(true);
    expect(state.codes[gh.id]).toMatch(/^\d{6}$/);

    // Reorder: hotp is index 0, gh is index 1 -> move gh up
    await useVaultStore.getState().moveAccount(gh.id, "up");
    expect(useVaultStore.getState().accounts[0]?.id).toBe(gh.id);

    // Pin & Edit metadata
    await useVaultStore.getState().togglePin(hotp.id);
    await useVaultStore
      .getState()
      .updateAccount(gh.id, { issuer: "GitHub Enterprise" });
    state = useVaultStore.getState();
    expect(state.accounts.find((a) => a.id === hotp.id)?.pinned).toBe(true);
    expect(state.accounts.find((a) => a.id === gh.id)?.issuer).toBe(
      "GitHub Enterprise",
    );

    // HOTP next code (RFC 4226 counter 0 -> 755224) + cooldown blocks rapid double click
    await useVaultStore.getState().nextHotpCode(hotp.id);
    expect(useVaultStore.getState().codes[hotp.id]).toBe("755224");
    expect(
      useVaultStore.getState().accounts.find((a) => a.id === hotp.id)?.counter,
    ).toBe(1);
    await useVaultStore.getState().nextHotpCode(hotp.id);
    // Still counter=1 because 3s cooldown is active
    expect(
      useVaultStore.getState().accounts.find((a) => a.id === hotp.id)?.counter,
    ).toBe(1);

    // Delete account
    await useVaultStore.getState().deleteAccount(gh.id);
    expect(useVaultStore.getState().accounts).toHaveLength(1);
  });

  it("handles password set -> lock -> unlock -> clear password flow via store", async () => {
    await useVaultStore.getState().init();
    await useVaultStore.getState().addAccount({
      id: "33333333-3333-4333-8333-333333333333",
      type: "totp",
      issuer: "Cloudflare",
      account: "ops",
      secret: "JBSWY3DPEHPK3PXP",
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      counter: 0,
      pinned: false,
      index: 0,
    });

    const setRes = await useVaultStore
      .getState()
      .changePassword("", "Vault@2026");
    expect(setRes.ok).toBe(true);
    expect(useVaultStore.getState().vaultKey).not.toBeNull();

    useVaultStore.getState().showToast("Copied", "success");
    useVaultStore.getState().setEditMode(true);
    useVaultStore.getState().openQrModal("otpauth://totp/x", "Cloudflare");
    await useVaultStore.getState().lockVault();
    expect(useVaultStore.getState().locked).toBe(true);
    expect(useVaultStore.getState().view).toBe("unlock");
    expect(useVaultStore.getState().accounts).toHaveLength(0);
    expect(useVaultStore.getState().toast).toBeNull();
    expect(useVaultStore.getState().editMode).toBe(false);
    expect(useVaultStore.getState().qrModalUri).toBeNull();

    expect(await useVaultStore.getState().unlock("wrong")).toBe(false);
    expect(await useVaultStore.getState().unlock("Vault@2026")).toBe(true);
    expect(useVaultStore.getState().locked).toBe(false);
    expect(useVaultStore.getState().accounts).toHaveLength(1);
    expect(
      useVaultStore.getState().codes["33333333-3333-4333-8333-333333333333"],
    ).toMatch(/^\d{6}$/);

    const wrongClear = await useVaultStore.getState().clearPassword("wrong");
    expect(wrongClear.ok).toBe(false);

    const okClear = await useVaultStore.getState().clearPassword("Vault@2026");
    expect(okClear.ok).toBe(true);
    expect(useVaultStore.getState().vaultKey).toBeNull();
  });

  it("manages toast state, kind, action, auto-dismiss, and manual dismiss", () => {
    vi.useFakeTimers();
    window.setTimeout = globalThis.setTimeout.bind(globalThis);
    window.clearTimeout = globalThis.clearTimeout.bind(globalThis);
    try {
      useVaultStore.getState().showToast("Copied", "success");
      expect(useVaultStore.getState().toast).toEqual({
        message: "Copied",
        kind: "success",
        action: undefined,
      });

      vi.advanceTimersByTime(2199);
      expect(useVaultStore.getState().toast).not.toBeNull();
      vi.advanceTimersByTime(1);
      expect(useVaultStore.getState().toast).toBeNull();

      const onClick = vi.fn();
      useVaultStore.getState().showToast("Unsupported page", "warning", {
        label: "Import QR",
        icon: "import-qr",
        onClick,
      });
      expect(useVaultStore.getState().toast?.kind).toBe("warning");
      expect(useVaultStore.getState().toast?.action?.label).toBe("Import QR");

      vi.advanceTimersByTime(2500);
      expect(useVaultStore.getState().toast).not.toBeNull();

      useVaultStore.getState().dismissToast();
      expect(useVaultStore.getState().toast).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears sensitive memory immediately on external autolock and enforces password policy on clearPassword", async () => {
    await useVaultStore.getState().init();
    await useVaultStore.getState().addAccount({
      id: "44444444-4444-4444-8444-444444444444",
      type: "totp",
      issuer: "GitHub",
      account: "sec@example.com",
      secret: "JBSWY3DPEHPK3PXP",
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      counter: 0,
      pinned: false,
      index: 0,
    });
    await useVaultStore.getState().changePassword("", "Vault@2026");

    // Simulate enterprise enforcePassword policy
    useVaultStore.setState({ policy: { enforcePassword: true } });
    const blockedClear = await useVaultStore
      .getState()
      .clearPassword("Vault@2026");
    expect(blockedClear).toEqual({ ok: false, error: "policy_enforced" });

    // Simulate background autolock alarm clearing session storage
    useVaultStore.getState().openQrModal("otpauth://totp/x", "GitHub");
    useVaultStore.getState().handleExternalLock();
    const state = useVaultStore.getState();
    expect(state.locked).toBe(true);
    expect(state.sessionKey).toBeNull();
    expect(state.accounts).toEqual([]);
    expect(state.codes).toEqual({});
    expect(state.qrModalUri).toBeNull();
    expect(state.view).toBe("unlock");
  });
});
