import type { VaultSessionKey } from "../core/types";

export interface CaptureRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type RuntimeMessage =
  | { action: "getCapture"; info: CaptureRect }
  | { action: "getTotp"; text: string }
  | { action: "cacheSessionKey"; sessionKey: VaultSessionKey }
  | { action: "lock" }
  | { action: "resetAutolock" }
  | { action: "setContentTab"; tabId: number }
  | { action: "updateContextMenu" }
  | { action: "importComplete" }
  | { action: "stopImport" };

export type ContentNotifyKind =
  | "added"
  | "errorqr"
  | "errorsecret"
  | "errorenc"
  | "migrationfail"
  | "migrationpartlyfail"
  | "migrationsuccess"
  | "text";

export type TabMessage =
  | { action: "capture" }
  | { action: "sendCaptureUrl"; info: CaptureRect & { url: string } }
  | { action: "stopCapture" }
  | { action: "pastecode"; code: string }
  | { action: "notify"; kind: ContentNotifyKind; detail?: string };

export async function sendRuntimeMessage(
  message: RuntimeMessage,
): Promise<{ ok: boolean }> {
  try {
    const res = (await chrome.runtime.sendMessage(message)) as
      | { ok: boolean }
      | undefined;
    return res ?? { ok: true };
  } catch {
    return { ok: false };
  }
}

export function sendTabMessageSafe(tabId: number, message: TabMessage): void {
  chrome.tabs.sendMessage(tabId, message).catch(() => {
    // Tab or content script may no longer be available
  });
}
