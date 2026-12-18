import { extractSiteContext, matchAccountsForSite } from "../core/domain";
import { parseGoogleMigrationUri } from "../core/migration";
import { generateOtpCode, isCounterBased } from "../core/otp";
import { parseOtpAuthUri } from "../core/otpauth";
import type { OtpAccount, VaultSessionKey } from "../core/types";
import { t } from "./i18n";
import { type RuntimeMessage, sendTabMessageSafe } from "./messages";
import {
  clearSessionKey,
  getManagedPolicy,
  getSessionKey,
  getSettings,
  getStoredContentTabId,
  getVaultKey,
  importAccountsIntoVault,
  loadVault,
  persistAccount,
  setSessionKey,
  setStoredContentTabId,
} from "./storage";
import { canInjectIntoTab, getCurrentTab, injectCaptureScript } from "./tabs";

export const AUTOLOCK_ALARM = "autolock";

export async function scheduleAutolock(): Promise<void> {
  await chrome.alarms.clear(AUTOLOCK_ALARM);
  const [policy, settings] = await Promise.all([
    getManagedPolicy(),
    getSettings(),
  ]);

  const minutes =
    typeof policy.enforceAutolock === "number" && policy.enforceAutolock > 0
      ? policy.enforceAutolock
      : settings.autolock;

  if (minutes > 0) {
    chrome.alarms.create(AUTOLOCK_ALARM, { delayInMinutes: minutes });
  }
}

async function getActiveSessionIfUnlocked(): Promise<{
  locked: boolean;
  sessionKey: VaultSessionKey | null;
}> {
  const [vaultKey, sessionKey] = await Promise.all([
    getVaultKey(),
    getSessionKey(),
  ]);
  const locked = Boolean(
    vaultKey && (!sessionKey || sessionKey.keyId !== vaultKey.id),
  );
  return { locked, sessionKey: locked ? null : sessionKey };
}

export async function handleDecodedQrText(
  text: string,
  tabId?: number,
): Promise<void> {
  const id = tabId ?? (await getStoredContentTabId());
  if (id === undefined || !text) {
    return;
  }

  if (/^otpauth-migration:/i.test(text)) {
    const uris = parseGoogleMigrationUri(text);
    if (uris.length === 0) {
      sendTabMessageSafe(id, { action: "notify", kind: "migrationfail" });
      return;
    }

    const { locked, sessionKey } = await getActiveSessionIfUnlocked();
    if (locked) {
      sendTabMessageSafe(id, { action: "notify", kind: "errorenc" });
      return;
    }

    const validAccounts: OtpAccount[] = [];
    let failedCount = 0;
    for (const uri of uris) {
      const parsed = parseOtpAuthUri(uri);
      if (parsed.ok) {
        validAccounts.push(parsed.account);
      } else {
        failedCount++;
      }
    }

    if (validAccounts.length === 0) {
      sendTabMessageSafe(id, { action: "notify", kind: "migrationfail" });
      return;
    }

    await importAccountsIntoVault(validAccounts, sessionKey);
    sendTabMessageSafe(id, {
      action: "notify",
      kind: failedCount > 0 ? "migrationpartlyfail" : "migrationsuccess",
    });
    return;
  }

  if (/^otpauth:\/\//i.test(text)) {
    const parsed = parseOtpAuthUri(text);
    if (!parsed.ok) {
      sendTabMessageSafe(id, {
        action: "notify",
        kind: parsed.reason === "invalid_secret" ? "errorsecret" : "errorqr",
        detail: parsed.secret,
      });
      return;
    }

    const { locked, sessionKey } = await getActiveSessionIfUnlocked();
    if (locked) {
      sendTabMessageSafe(id, { action: "notify", kind: "errorenc" });
      return;
    }

    await importAccountsIntoVault([parsed.account], sessionKey);
    sendTabMessageSafe(id, {
      action: "notify",
      kind: "added",
      detail: parsed.account.account || parsed.account.issuer,
    });
    return;
  }

  if (text === "error decoding QR Code") {
    sendTabMessageSafe(id, { action: "notify", kind: "errorqr" });
    return;
  }

  sendTabMessageSafe(id, { action: "notify", kind: "text", detail: text });
}

export async function openTiny2faPanel(): Promise<void> {
  const isFirefox = navigator.userAgent.includes("Firefox");
  await chrome.windows.create({
    url: chrome.runtime.getURL("/popup.html?popup=true"),
    type: (isFirefox
      ? "detached_panel"
      : "popup") as chrome.windows.createTypeEnum,
    height: 580,
    width: 360,
    focused: true,
  });
}

async function openTiny2faAfterImport(
  importTabId?: number,
  targetWindowId?: number,
): Promise<void> {
  const windowTabs =
    targetWindowId !== undefined
      ? await chrome.tabs.query({ windowId: targetWindowId })
      : [];

  if (importTabId !== undefined && windowTabs.length <= 1) {
    // Keep browser alive by opening the Tiny2FA panel before closing the sole tab
    await openTiny2faPanel();
    await chrome.tabs.remove(importTabId).catch(() => {
      // Tab may already be closed
    });
    return;
  }

  if (importTabId !== undefined) {
    await chrome.tabs.remove(importTabId).catch(() => {
      // Tab may already be closed
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
  }

  if (typeof chrome.action?.openPopup === "function") {
    try {
      await chrome.action.openPopup(
        targetWindowId !== undefined ? { windowId: targetWindowId } : undefined,
      );
      return;
    } catch {
      // Fallback to panel window when openPopup is unavailable or blocked
    }
  }

  await openTiny2faPanel();
}

export function handleContextMenuClick(
  _info: chrome.contextMenus.OnClickData,
  tab?: chrome.tabs.Tab,
): void {
  const params = new URLSearchParams({ popup: "true" });
  if (tab?.url && tab?.title) {
    params.set("url", tab.url);
    params.set("title", tab.title);
  }
  const isFirefox = navigator.userAgent.includes("Firefox");
  chrome.windows.create({
    url: chrome.runtime.getURL(`/popup.html?${params.toString()}`),
    type: (isFirefox
      ? "detached_panel"
      : "popup") as chrome.windows.createTypeEnum,
    height: 520,
    width: 340,
  });
}

export function ensureContextMenuListener(): void {
  if (
    chrome.contextMenus?.onClicked &&
    !chrome.contextMenus.onClicked.hasListener(handleContextMenuClick)
  ) {
    chrome.contextMenus.onClicked.addListener(handleContextMenuClick);
  }
}

export async function updateContextMenu(): Promise<void> {
  const settings = await getSettings();
  const hasPermission = await chrome.permissions.contains({
    permissions: ["contextMenus"],
  });
  if (!hasPermission || !chrome.contextMenus) {
    return;
  }

  ensureContextMenuListener();

  await new Promise<void>((resolve) => {
    chrome.contextMenus.removeAll(() => resolve());
  });

  if (settings.enableContextMenu) {
    chrome.contextMenus.create({
      id: "tiny2faContextMenu",
      title: t("extName", "Tiny2FA"),
      contexts: ["all"],
    });
  }
}

export async function handleRuntimeMessage(
  message: RuntimeMessage,
  sender: chrome.runtime.MessageSender,
): Promise<boolean> {
  if (!message || typeof message !== "object") {
    return false;
  }
  if (!chrome.runtime.id || sender.id !== chrome.runtime.id) {
    return false;
  }

  const extensionOrigin = chrome.runtime.getURL("");
  const isExtensionPage = sender.tab
    ? Boolean(sender.url?.startsWith(extensionOrigin))
    : !sender.url || sender.url.startsWith(extensionOrigin);

  switch (message.action) {
    case "getCapture": {
      if (!sender.tab || sender.tab.id === undefined) {
        return false;
      }
      const storedTabId = await getStoredContentTabId();
      if (storedTabId === undefined || sender.tab.id !== storedTabId) {
        return false;
      }
      const dataUrl = await chrome.tabs.captureVisibleTab(sender.tab.windowId, {
        format: "png",
      });
      sendTabMessageSafe(sender.tab.id, {
        action: "sendCaptureUrl",
        info: { ...message.info, url: dataUrl },
      });
      return true;
    }

    case "getTotp": {
      if (!sender.tab || sender.tab.id === undefined) {
        return false;
      }
      const storedTabId = await getStoredContentTabId();
      if (storedTabId === undefined || sender.tab.id !== storedTabId) {
        return false;
      }
      await setStoredContentTabId(null);
      await handleDecodedQrText(message.text, sender.tab.id);
      return true;
    }

    case "cacheSessionKey": {
      if (
        !isExtensionPage ||
        !message.sessionKey?.keyId ||
        !message.sessionKey?.rawKeyBase64
      ) {
        return false;
      }
      await setSessionKey(message.sessionKey);
      await scheduleAutolock();
      return true;
    }

    case "lock": {
      if (!isExtensionPage) {
        return false;
      }
      await clearSessionKey();
      await chrome.alarms.clear(AUTOLOCK_ALARM);
      return true;
    }

    case "resetAutolock": {
      if (!isExtensionPage) {
        return false;
      }
      await scheduleAutolock();
      return true;
    }

    case "setContentTab": {
      if (!isExtensionPage || typeof message.tabId !== "number") {
        return false;
      }
      await setStoredContentTabId(message.tabId);
      return true;
    }

    case "updateContextMenu": {
      if (!isExtensionPage) {
        return false;
      }
      await updateContextMenu();
      return true;
    }

    case "importComplete": {
      if (!isExtensionPage) {
        return false;
      }
      await openTiny2faAfterImport(sender.tab?.id, sender.tab?.windowId);
      return true;
    }

    default:
      return false;
  }
}

export async function handleCommand(command: string): Promise<void> {
  const { locked: sessionLocked, sessionKey } =
    await getActiveSessionIfUnlocked();

  if (command === "scan-qr") {
    if (sessionLocked) {
      return;
    }
    const tab = await getCurrentTab();
    if (!canInjectIntoTab(tab)) {
      return;
    }
    await injectCaptureScript(tab.id);
    await setStoredContentTabId(tab.id);
    sendTabMessageSafe(tab.id, { action: "capture" });
    return;
  }

  if (command === "autofill") {
    const tab = await getCurrentTab();
    if (!canInjectIntoTab(tab)) {
      return;
    }
    const { accounts, locked } = await loadVault(sessionKey);
    if (locked || accounts.length === 0) {
      return;
    }
    const site = extractSiteContext(tab.url, tab.title);
    const matched = matchAccountsForSite(site, accounts, {
      strictHostOnly: true,
    });
    if (matched.length !== 1 || !matched[0]) {
      return;
    }
    const settings = await getSettings();
    const account = matched[0];
    try {
      const code = await generateOtpCode({
        type: account.type,
        secret: account.secret,
        counter: account.counter,
        period: account.period,
        digits: account.digits,
        algorithm: account.algorithm,
        clockOffsetSec: settings.offset,
      });
      await injectCaptureScript(tab.id);
      if (isCounterBased(account.type)) {
        await persistAccount(
          { ...account, counter: account.counter + 1 },
          sessionKey,
        );
      }
      sendTabMessageSafe(tab.id, { action: "pastecode", code });
    } catch {
      // Ignore invalid secret or restricted tab
    }
  }
}

export async function handleAutolockAlarm(): Promise<void> {
  await clearSessionKey();
  const targetTabId = await getStoredContentTabId();
  if (targetTabId !== undefined) {
    sendTabMessageSafe(targetTabId, { action: "stopCapture" });
    await setStoredContentTabId(null);
  }
  chrome.runtime.sendMessage({ action: "stopImport" }).catch(() => {
    // Import page may not be open
  });
}
