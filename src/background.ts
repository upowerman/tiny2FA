import { Encryption } from "./models/encryption";
import { EntryStorage, ManagedStorage } from "./models/storage";
import {
  getSiteName,
  getMatchedEntries,
  getCurrentTab,
  okToInjectContentScript,
} from "./utils";
import { CodeState } from "./models/otp";

import { getOTPAuthPerLineFromOPTAuthMigration } from "./models/migration";
import { parseOtpAuthUri } from "./models/otpauth";
import { isFirefox } from "./browser";
import { UserSettings } from "./models/settings";

let contentTabId: number | undefined;

async function setContentTabId(tabId?: number) {
  contentTabId = tabId;
  await chrome.storage.session.set({ contentTabId: tabId ?? null });
}

async function resolveContentTabId(
  senderTab?: chrome.tabs.Tab
): Promise<number | undefined> {
  if (senderTab?.id !== undefined) {
    return senderTab.id;
  }
  if (contentTabId !== undefined) {
    return contentTabId;
  }
  const { contentTabId: storedId } = await chrome.storage.session.get(
    "contentTabId"
  );
  return typeof storedId === "number" ? storedId : undefined;
}

function sendTabMessageSafe(tabId: number, payload: unknown) {
  chrome.tabs.sendMessage(tabId, payload).catch(() => {
    // Ignore when content script or tab is no longer available
  });
}

async function handleRuntimeMessage(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  message: any,
  sender: chrome.runtime.MessageSender
) {
  if (!message || typeof message !== "object") {
    return;
  }

  if (sender.id && sender.id !== chrome.runtime.id) {
    return;
  }

  const isExtensionPage = !sender.tab;
  await UserSettings.updateItems();

  if (message.action === "getCapture") {
    if (!sender.tab) {
      return;
    }
    const url = await getCapture(sender.tab);
    const targetTabId = await resolveContentTabId(sender.tab);
    if (targetTabId !== undefined) {
      message.info.url = url;
      sendTabMessageSafe(targetTabId, {
        action: "sendCaptureUrl",
        info: message.info,
      });
    }
  } else if (message.action === "getTotp") {
    const targetTabId = await resolveContentTabId(sender.tab);
    await getTotp(message.info, false, targetTabId);
  } else if (message.action === "cachePassphrase") {
    if (!isExtensionPage) {
      return;
    }
    await chrome.storage.session.set({
      cachedPassphrase: message.value,
      cachedKeyId: message.keyId,
    });
    await chrome.alarms.clear("autolock");
    await setAutolock();
  } else if (message.action === "lock") {
    if (!isExtensionPage) {
      return;
    }
    await chrome.storage.session.set({
      cachedPassphrase: null,
      cachedKeyId: null,
    });
  } else if (message.action === "resetAutolock") {
    if (!isExtensionPage) {
      return;
    }
    await chrome.alarms.clear("autolock");
    await setAutolock();
  } else if (message.action === "updateContentTab") {
    if (!isExtensionPage) {
      return;
    }
    await setContentTabId(message.data?.id);
  } else if (message.action === "updateContextMenu") {
    if (!isExtensionPage) {
      return;
    }
    await updateContextMenu();
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleRuntimeMessage(message, sender)
    .then(() => sendResponse({ ok: true }))
    .catch((err) => {
      console.error("Error handling runtime message:", err);
      sendResponse({ ok: false });
    });
  return true;
});

chrome.alarms.onAlarm.addListener(() => {
  void (async () => {
    await chrome.storage.session.set({
      cachedPassphrase: null,
      cachedKeyId: null,
    });
    const targetTabId = await resolveContentTabId();
    if (targetTabId !== undefined) {
      sendTabMessageSafe(targetTabId, { action: "stopCapture" });
    }
    chrome.runtime.sendMessage({ action: "stopImport" }).catch(() => {
      // Import page may not be open
    });
  })();
});

async function getCapture(tab: chrome.tabs.Tab) {
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
    format: "png",
  });

  return dataUrl;
}

async function getTotp(text: string, silent = false, tabId?: number) {
  const id = tabId ?? (await resolveContentTabId());
  if (id === undefined || !text) {
    return false;
  }

  if (text.indexOf("otpauth://") !== 0) {
    if (text.indexOf("otpauth-migration://") === 0) {
      const otpUrls = getOTPAuthPerLineFromOPTAuthMigration(text);
      if (otpUrls.length === 0) {
        !silent && sendTabMessageSafe(id, { action: "migrationfail" });
        return false;
      }

      const {
        cachedPassphrase,
        cachedKeyId,
      } = await chrome.storage.session.get();
      const encryption = new Encryption(cachedPassphrase, cachedKeyId);
      if (
        (await EntryStorage.hasEncryptionKey()) !==
        encryption.getEncryptionStatus()
      ) {
        !silent && sendTabMessageSafe(id, { action: "errorenc" });
        return false;
      }

      const entryData: { [hash: string]: RawOTPStorage } = {};
      let failedCount = 0;
      for (const otpUrl of otpUrls) {
        const parsed = parseOtpAuthUri(otpUrl);
        if (parsed.ok) {
          entryData[parsed.entry.hash] = parsed.entry;
        } else {
          failedCount++;
        }
      }

      const succeededCount = Object.keys(entryData).length;
      if (succeededCount === 0) {
        !silent && sendTabMessageSafe(id, { action: "migrationfail" });
        return false;
      }

      await EntryStorage.import(encryption, entryData);

      if (failedCount > 0) {
        !silent && sendTabMessageSafe(id, { action: "migrationpartlyfail" });
        return true;
      }

      !silent && sendTabMessageSafe(id, { action: "migrationsuccess" });
      return true;
    } else if (text === "error decoding QR Code") {
      !silent && sendTabMessageSafe(id, { action: "errorqr" });
      return false;
    } else {
      !silent && sendTabMessageSafe(id, { action: "text", text });
      return true;
    }
  } else {
    const parsed = parseOtpAuthUri(text);
    if (!parsed.ok) {
      if (parsed.reason === "invalid_secret") {
        !silent &&
          sendTabMessageSafe(id, {
            action: "errorsecret",
            secret: parsed.secret,
          });
      } else {
        !silent && sendTabMessageSafe(id, { action: "errorqr" });
      }
      return false;
    }

    const {
      cachedPassphrase,
      cachedKeyId,
    } = await chrome.storage.session.get();
    const encryption = new Encryption(cachedPassphrase, cachedKeyId);
    if (
      // If the entries are encrypted and we aren't unlocked, error.
      (await EntryStorage.hasEncryptionKey()) !==
      encryption.getEncryptionStatus()
    ) {
      !silent && sendTabMessageSafe(id, { action: "errorenc" });
      return false;
    }

    const entryData: { [hash: string]: RawOTPStorage } = {
      [parsed.entry.hash]: parsed.entry,
    };
    await EntryStorage.import(encryption, entryData);
    !silent &&
      sendTabMessageSafe(id, {
        action: "added",
        account: parsed.entry.account || parsed.entry.issuer || "",
      });
    return true;
  }
}

chrome.commands.onCommand.addListener((command: string) => {
  void handleCommand(command);
});

async function handleCommand(command: string) {
  const { cachedPassphrase, cachedKeyId } = await chrome.storage.session.get();

  let tab: chrome.tabs.Tab | undefined;

  switch (command) {
    case "scan-qr": {
      const hasEncryptionKey = await EntryStorage.hasEncryptionKey();
      if (hasEncryptionKey && !cachedPassphrase) {
        return;
      }

      tab = await getCurrentTab();
      if (okToInjectContentScript(tab)) {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["/dist/content.js"],
        });
        await chrome.scripting.insertCSS({
          target: { tabId: tab.id },
          files: ["/css/content.css"],
        });

        await setContentTabId(tab.id);
        sendTabMessageSafe(tab.id, { action: "capture" });
      }
      break;
    }

    case "autofill":
      tab = await getCurrentTab();
      if (okToInjectContentScript(tab)) {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["/dist/content.js"],
        });
        await chrome.scripting.insertCSS({
          target: { tabId: tab.id },
          files: ["/css/content.css"],
        });

        await setContentTabId(tab.id);

        const siteName = await getSiteName();
        const entries = await EntryStorage.get();
        const encryption = new Encryption(cachedPassphrase, cachedKeyId);
        if (encryption.getEncryptionStatus()) {
          for (const entry of entries) {
            entry.applyEncryption(encryption);
          }
        }
        const matchedEntries = getMatchedEntries(siteName, entries);

        if (matchedEntries && matchedEntries.length === 1) {
          const entry = matchedEntries[0];

          if (
            entry.code !== CodeState.Encrypted &&
            entry.code !== CodeState.Invalid
          ) {
            sendTabMessageSafe(tab.id, {
              action: "pastecode",
              code: entry.code,
            });
          }
        }
      }
      break;

    default:
      break;
  }
}

async function setAutolock() {
  const enforcedAutolock = Number(
    await ManagedStorage.get("enforceAutolock", false)
  );

  if (enforcedAutolock && enforcedAutolock > 0) {
    chrome.alarms.create("autolock", { delayInMinutes: enforcedAutolock });
    return;
  }

  // Set default autolock value
  if (UserSettings.items.autolock === undefined) {
    UserSettings.items.autolock = 30;
  }

  if (Number(UserSettings.items.autolock) > 0) {
    chrome.alarms.create("autolock", {
      delayInMinutes: Number(UserSettings.items.autolock),
    });
  }
}

function handleContextMenuClick(
  _info: chrome.contextMenus.OnClickData,
  tab?: chrome.tabs.Tab
) {
  let popupUrl = "view/popup.html?popup=true";
  if (tab && tab.url && tab.title) {
    popupUrl +=
      "&url=" +
      encodeURIComponent(tab.url) +
      "&title=" +
      encodeURIComponent(tab.title);
  }
  const windowType = isFirefox ? "detached_panel" : "panel";
  chrome.windows.create({
    url: chrome.runtime.getURL(popupUrl),
    type: windowType as chrome.windows.createTypeEnum,
    height: 400,
    width: 320,
  });
}

function ensureContextMenuListener() {
  if (
    chrome.contextMenus?.onClicked &&
    !chrome.contextMenus.onClicked.hasListener(handleContextMenuClick)
  ) {
    chrome.contextMenus.onClicked.addListener(handleContextMenuClick);
  }
}

// Register top-level synchronously when optional contextMenus permission is already granted
ensureContextMenuListener();

chrome.runtime.onInstalled.addListener(() => {
  void updateContextMenu();
});

chrome.runtime.onStartup.addListener(() => {
  void updateContextMenu();
});

async function updateContextMenu() {
  await UserSettings.updateItems();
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

  if (UserSettings.items.enableContextMenu === true) {
    chrome.contextMenus.create({
      id: "otpContextMenu",
      title: chrome.i18n.getMessage("extName"),
      contexts: ["all"],
    });
  }
}
