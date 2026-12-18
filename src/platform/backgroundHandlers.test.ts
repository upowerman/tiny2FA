import { beforeEach, describe, expect, it, vi } from "vitest";
import { createVaultKey } from "../core/crypto";
import type { OtpAccount } from "../core/types";
import {
  handleCommand,
  handleDecodedQrText,
  handleRuntimeMessage,
} from "./backgroundHandlers";
import { loadVault, persistAccounts, setStoredContentTabId } from "./storage";

function createMemoryStorageArea() {
  let store: Record<string, unknown> = {};
  return {
    get: async (
      keys?: string | string[] | Record<string, unknown> | null,
    ): Promise<Record<string, unknown>> => {
      if (!keys) return structuredClone(store);
      if (typeof keys === "string") {
        return keys in store ? { [keys]: structuredClone(store[keys]) } : {};
      }
      const out: Record<string, unknown> = {};
      for (const k of Array.isArray(keys) ? keys : Object.keys(keys)) {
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

function setupBackgroundChromeMock() {
  const local = createMemoryStorageArea();
  const sync = createMemoryStorageArea();
  const session = createMemoryStorageArea();
  const sentTabMessages: Array<{ tabId: number; message: unknown }> = [];
  const executedScripts: Array<unknown> = [];

  const extId = "mock-extension-id";

  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    writable: true,
    value: {
      runtime: {
        id: extId,
        lastError: undefined,
        getURL: (p: string) => `chrome-extension://${extId}/${p}`,
        sendMessage: vi.fn(async () => ({ ok: true })),
      },
      storage: {
        local,
        sync,
        session,
        managed: {
          get: (cb: (data: Record<string, unknown>) => void) => cb({}),
        },
      },
      alarms: {
        clear: vi.fn(async () => true),
        create: vi.fn(),
      },
      windows: {
        getCurrent: vi.fn(async () => ({ id: 1 })),
      },
      tabs: {
        query: vi.fn(async () => [
          {
            id: 42,
            windowId: 1,
            url: "https://office.example.com/2fa",
            title: "Verify",
          },
        ]),
        captureVisibleTab: vi.fn(async () => "data:image/png;base64,AAAA"),
        sendMessage: vi.fn(async (tabId: number, message: unknown) => {
          sentTabMessages.push({ tabId, message });
          return undefined;
        }),
      },
      scripting: {
        executeScript: vi.fn(async (opts: unknown) => {
          executedScripts.push(opts);
          return [];
        }),
      },
    },
  });

  return { extId, sync, session, sentTabMessages, executedScripts };
}

describe("platform/backgroundHandlers (security & HOTP command)", () => {
  let env: ReturnType<typeof setupBackgroundChromeMock>;

  beforeEach(() => {
    env = setupBackgroundChromeMock();
  });

  it("rejects messages missing sender.id, from foreign extensions, or privileged calls from content tabs", async () => {
    expect(
      await handleRuntimeMessage(
        { action: "lock" },
        {} as chrome.runtime.MessageSender,
      ),
    ).toBe(false);

    expect(
      await handleRuntimeMessage({ action: "lock" }, {
        id: "evil-ext-id",
      } as chrome.runtime.MessageSender),
    ).toBe(false);

    const contentSender = {
      id: env.extId,
      tab: { id: 42, windowId: 1 },
      url: "https://evil.example.com/",
    } as chrome.runtime.MessageSender;

    expect(
      await handleRuntimeMessage(
        {
          action: "cacheSessionKey",
          sessionKey: { keyId: "k", rawKeyBase64: "x" },
        },
        contentSender,
      ),
    ).toBe(false);
    expect(await handleRuntimeMessage({ action: "lock" }, contentSender)).toBe(
      false,
    );
    expect(
      await handleRuntimeMessage(
        { action: "setContentTab", tabId: 99 },
        contentSender,
      ),
    ).toBe(false);
  });

  it("binds getCapture/getTotp strictly to active storedContentTabId and consumes it", async () => {
    const tab42Sender = {
      id: env.extId,
      tab: { id: 42, windowId: 1 },
      url: "https://example.com/",
    } as chrome.runtime.MessageSender;
    const tab99Sender = {
      id: env.extId,
      tab: { id: 99, windowId: 1 },
      url: "https://other.com/",
    } as chrome.runtime.MessageSender;

    // Rejected when no capture session is active
    expect(
      await handleRuntimeMessage(
        {
          action: "getCapture",
          info: { left: 0, top: 0, width: 50, height: 50 },
        },
        tab42Sender,
      ),
    ).toBe(false);

    await setStoredContentTabId(42);

    // Rejected from another tab
    expect(
      await handleRuntimeMessage(
        {
          action: "getCapture",
          info: { left: 0, top: 0, width: 50, height: 50 },
        },
        tab99Sender,
      ),
    ).toBe(false);

    // Allowed from active capture tab
    expect(
      await handleRuntimeMessage(
        {
          action: "getCapture",
          info: { left: 0, top: 0, width: 50, height: 50 },
        },
        tab42Sender,
      ),
    ).toBe(true);
    expect(env.sentTabMessages.at(-1)?.message).toMatchObject({
      action: "sendCaptureUrl",
    });

    // getTotp succeeds once then clears storedContentTabId to prevent replay
    expect(
      await handleRuntimeMessage(
        {
          action: "getTotp",
          text: "otpauth://totp/GitHub:alice?secret=JBSWY3DPEHPK3PXP&issuer=GitHub",
        },
        tab42Sender,
      ),
    ).toBe(true);
    expect(
      await handleRuntimeMessage(
        {
          action: "getTotp",
          text: "otpauth://totp/GitHub:bob?secret=JBSWY3DPEHPK3PXP&issuer=GitHub",
        },
        tab42Sender,
      ),
    ).toBe(false);
  });

  it("notifies locked error on QR import when sessionKey keyId mismatches vaultKey", async () => {
    const { keyRecord } = await createVaultKey("Pass#1", 10_000);
    await env.sync.set({ [keyRecord.id]: keyRecord });
    await env.session.set({
      tiny2faSessionKey: { keyId: "stale-key-id", rawKeyBase64: "AAAA" },
    });

    await handleDecodedQrText(
      "otpauth://totp/GitHub:alice?secret=JBSWY3DPEHPK3PXP&issuer=GitHub",
      42,
    );
    expect(env.sentTabMessages.at(-1)).toEqual({
      tabId: 42,
      message: { action: "notify", kind: "errorenc" },
    });
  });

  it("increments and persists HOTP counter on autofill keyboard command", async () => {
    const hotp: OtpAccount = {
      id: "hotp-1",
      type: "hotp",
      issuer: "Office::office.example.com",
      account: "user@office.example.com",
      secret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      counter: 0,
      pinned: false,
      index: 0,
    };
    await persistAccounts([hotp], null);

    await handleCommand("autofill");
    expect(env.sentTabMessages.at(-1)).toEqual({
      tabId: 42,
      message: { action: "pastecode", code: "755224" },
    });

    const loaded = await loadVault(null);
    expect(loaded.accounts[0]?.counter).toBe(1);
  });
});
