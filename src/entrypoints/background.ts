import { extractSiteContext, matchAccountsForSite } from "../core/domain";
import { parseGoogleMigrationUri } from "../core/migration";
import { generateOtpCode } from "../core/otp";
import { parseOtpAuthUri } from "../core/otpauth";
import type { OtpAccount } from "../core/types";
import { t } from "../platform/i18n";
import { type RuntimeMessage, sendTabMessageSafe } from "../platform/messages";
import {
  clearSessionKey,
  getManagedPolicy,
  getSessionKey,
  getSettings,
  getStoredContentTabId,
  hasVaultKey,
  importAccountsIntoVault,
  loadVault,
  setSessionKey,
  setStoredContentTabId,
} from "../platform/storage";
import {
  canInjectIntoTab,
  getCurrentTab,
  injectCaptureScript,
} from "../platform/tabs";

const AUTOLOCK_ALARM = "autolock";

async function scheduleAutolock(): Promise<void> {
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

async function resolveTargetTabId(
  senderTab?: chrome.tabs.Tab,
): Promise<number | undefined> {
  if (senderTab?.id !== undefined) {
    return senderTab.id;
  }
  return getStoredContentTabId();
}

async function handleDecodedQrText(
  text: string,
  tabId?: number,
): Promise<void> {
  const id = tabId ?? (await getStoredContentTabId());
  if (id === undefined || !text) {
    return;
  }

  if (text.startsWith("otpauth-migration:")) {
    const uris = parseGoogleMigrationUri(text);
    if (uris.length === 0) {
      sendTabMessageSafe(id, { action: "notify", kind: "migrationfail" });
      return;
    }

    const sessionKey = await getSessionKey();
    const locked = (await hasVaultKey()) && !sessionKey;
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

  if (text.startsWith("otpauth://")) {
    const parsed = parseOtpAuthUri(text);
    if (!parsed.ok) {
      sendTabMessageSafe(id, {
        action: "notify",
        kind: parsed.reason === "invalid_secret" ? "errorsecret" : "errorqr",
        detail: parsed.secret,
      });
      return;
    }

    const sessionKey = await getSessionKey();
    const locked = (await hasVaultKey()) && !sessionKey;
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

async function handleRuntimeMessage(
  message: RuntimeMessage,
  sender: chrome.runtime.MessageSender,
): Promise<void> {
  if (!message || typeof message !== "object") {
    return;
  }
  if (sender.id && sender.id !== chrome.runtime.id) {
    return;
  }

  const extensionOrigin = chrome.runtime.getURL("");
  const isExtensionPage =
    !sender.tab || Boolean(sender.url?.startsWith(extensionOrigin));

  switch (message.action) {
    case "getCapture": {
      if (!sender.tab) {
        return;
      }
      const dataUrl = await chrome.tabs.captureVisibleTab(sender.tab.windowId, {
        format: "png",
      });
      const targetTabId = await resolveTargetTabId(sender.tab);
      if (targetTabId !== undefined) {
        sendTabMessageSafe(targetTabId, {
          action: "sendCaptureUrl",
          info: { ...message.info, url: dataUrl },
        });
      }
      break;
    }

    case "getTotp": {
      const targetTabId = await resolveTargetTabId(sender.tab);
      await handleDecodedQrText(message.text, targetTabId);
      break;
    }

    case "cacheSessionKey": {
      if (!isExtensionPage) {
        return;
      }
      await setSessionKey(message.sessionKey);
      await scheduleAutolock();
      break;
    }

    case "lock": {
      if (!isExtensionPage) {
        return;
      }
      await clearSessionKey();
      await chrome.alarms.clear(AUTOLOCK_ALARM);
      break;
    }

    case "resetAutolock": {
      if (!isExtensionPage) {
        return;
      }
      await scheduleAutolock();
      break;
    }

    case "setContentTab": {
      if (!isExtensionPage) {
        return;
      }
      await setStoredContentTabId(message.tabId);
      break;
    }

    case "updateContextMenu": {
      if (!isExtensionPage) {
        return;
      }
      await updateContextMenu();
      break;
    }

    case "importComplete": {
      if (!isExtensionPage) {
        return;
      }
      await openTiny2faAfterImport(sender.tab?.id, sender.tab?.windowId);
      break;
    }

    default:
      break;
  }
}

async function openTiny2faPanel(): Promise<void> {
  const isFirefox = navigator.userAgent.includes("Firefox");
  await chrome.windows.create({
    url: chrome.runtime.getURL("/popup.html?popup=true"),
    type: (isFirefox
      ? "detached_panel"
      : "panel") as chrome.windows.createTypeEnum,
    height: 560,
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

async function handleCommand(command: string): Promise<void> {
  const sessionKey = await getSessionKey();
  const vaultHasKey = await hasVaultKey();

  if (command === "scan-qr") {
    if (vaultHasKey && !sessionKey) {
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
    const matched = matchAccountsForSite(site, accounts);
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
      await setStoredContentTabId(tab.id);
      sendTabMessageSafe(tab.id, { action: "pastecode", code });
    } catch {
      // Ignore invalid secret
    }
  }
}

function handleContextMenuClick(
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
      : "panel") as chrome.windows.createTypeEnum,
    height: 520,
    width: 340,
  });
}

function ensureContextMenuListener(): void {
  if (
    chrome.contextMenus?.onClicked &&
    !chrome.contextMenus.onClicked.hasListener(handleContextMenuClick)
  ) {
    chrome.contextMenus.onClicked.addListener(handleContextMenuClick);
  }
}

async function updateContextMenu(): Promise<void> {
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

export default defineBackground(() => {
  ensureContextMenuListener();

  chrome.runtime.onInstalled.addListener(() => {
    void updateContextMenu();
  });

  chrome.runtime.onStartup.addListener(() => {
    void updateContextMenu();
  });

  chrome.runtime.onMessage.addListener(
    (message: RuntimeMessage, sender, sendResponse) => {
      handleRuntimeMessage(message, sender)
        .then(() => sendResponse({ ok: true }))
        .catch((err) => {
          console.error("Background message error:", err);
          sendResponse({ ok: false });
        });
      return true;
    },
  );

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== AUTOLOCK_ALARM) {
      return;
    }
    void (async () => {
      await clearSessionKey();
      const targetTabId = await getStoredContentTabId();
      if (targetTabId !== undefined) {
        sendTabMessageSafe(targetTabId, { action: "stopCapture" });
      }
      chrome.runtime.sendMessage({ action: "stopImport" }).catch(() => {
        // Import page may not be open
      });
    })();
  });

  chrome.commands.onCommand.addListener((command) => {
    void handleCommand(command);
  });
});
