import { sendRuntimeMessage, sendTabMessageSafe } from "./messages";

export interface InjectableTab extends chrome.tabs.Tab {
  id: number;
  url: string;
}

export async function getCurrentTab(): Promise<chrome.tabs.Tab | undefined> {
  const currentWindow = await chrome.windows.getCurrent();
  const [tab] = await chrome.tabs.query({
    active: true,
    windowId: currentWindow.id,
  });
  return tab;
}

export function canInjectIntoTab(tab?: chrome.tabs.Tab): tab is InjectableTab {
  return Boolean(
    tab &&
      tab.id !== undefined &&
      tab.url !== undefined &&
      (tab.url.startsWith("https://") ||
        tab.url.startsWith("http://") ||
        tab.url.startsWith("file://")),
  );
}

export async function injectCaptureScript(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["/content-capture.js"],
  });
}

export async function startTabQrCapture(options: {
  onAlert: (message: string) => void;
  onConfirmLocalFile: () => Promise<boolean>;
  unsupportedMessage: string;
  captureFailedMessage: string;
}): Promise<void> {
  const tab = await getCurrentTab();
  if (!canInjectIntoTab(tab)) {
    options.onAlert(options.unsupportedMessage);
    return;
  }

  try {
    await injectCaptureScript(tab.id);
  } catch {
    if (tab.url.startsWith("file://")) {
      if (await options.onConfirmLocalFile()) {
        chrome.tabs.create({
          url: chrome.runtime.getURL("/import.html?tab=qr"),
        });
      }
      return;
    }
    options.onAlert(options.unsupportedMessage);
    return;
  }

  await sendRuntimeMessage({ action: "setContentTab", tabId: tab.id });
  try {
    const response = await chrome.tabs.sendMessage(tab.id, {
      action: "capture",
    });
    if (response === "beginCapture") {
      window.close();
    } else {
      options.onAlert(options.captureFailedMessage);
    }
  } catch {
    options.onAlert(options.captureFailedMessage);
  }
}

export async function autofillCodeInCurrentTab(code: string): Promise<void> {
  try {
    const tab = await getCurrentTab();
    if (!canInjectIntoTab(tab)) {
      return;
    }
    await injectCaptureScript(tab.id);
    sendTabMessageSafe(tab.id, { action: "pastecode", code });
  } catch {
    // Ignore restricted pages
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }

  return new Promise<boolean>((resolve) => {
    chrome.permissions.request(
      { permissions: ["clipboardWrite"] },
      (granted) => {
        if (!granted) {
          resolve(false);
          return;
        }
        const el = document.createElement("textarea");
        el.value = text;
        el.style.position = "fixed";
        el.style.opacity = "0";
        document.body.appendChild(el);
        el.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(el);
        resolve(ok);
      },
    );
  });
}
