export async function getSiteName() {
  const tab = await getCurrentTab();
  const query =
    typeof document !== "undefined"
      ? new URLSearchParams(document.location.search.substring(1))
      : new URLSearchParams();

  let title: string | null;
  let url: string | null;
  const titleFromQuery = query.get("title");
  const urlFromQuery = query.get("url");

  if (titleFromQuery && urlFromQuery) {
    title = titleFromQuery.replace(/[^a-z0-9]/gi, "").toLowerCase();
    url = urlFromQuery;
  } else {
    if (!tab) {
      return [null, null];
    }

    title = tab.title?.replace(/[^a-z0-9]/gi, "").toLowerCase() ?? null;
    url = tab.url ?? null;
  }

  if (!url) {
    return [title, null];
  }

  let hostname: string;
  try {
    const urlParser = new URL(url);
    hostname = urlParser.hostname; // it's always lower case
  } catch {
    return [title, null];
  }

  // try to parse name from hostname
  // i.e. hostname is www.example.com
  // name should be example
  let nameFromDomain = "";

  // ip address
  if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
    nameFromDomain = hostname;
  }

  // local network
  if (hostname.indexOf(".") === -1) {
    nameFromDomain = hostname;
  }

  const hostLevelUnits = hostname.split(".");

  if (hostLevelUnits.length === 2) {
    nameFromDomain = hostLevelUnits[0];
  }

  // www.example.com
  // example.com.cn
  if (hostLevelUnits.length > 2) {
    // example.com.cn
    if (
      ["com", "net", "org", "edu", "gov", "co"].indexOf(
        hostLevelUnits[hostLevelUnits.length - 2]
      ) !== -1
    ) {
      nameFromDomain = hostLevelUnits[hostLevelUnits.length - 3];
    } else {
      // www.example.com
      nameFromDomain = hostLevelUnits[hostLevelUnits.length - 2];
    }
  }

  nameFromDomain = nameFromDomain.replace(/-/g, "").toLowerCase();

  return [title, nameFromDomain, hostname];
}

export function getMatchedEntries(
  siteName: Array<string | null>,
  entries: OTPEntryInterface[]
) {
  if (siteName.length < 2) {
    return false;
  }

  const matched = [];

  for (const entry of entries) {
    if (isMatchedEntry(siteName, entry)) {
      matched.push(entry);
    }
  }

  return matched;
}

export function getMatchedEntriesHash(
  siteName: Array<string | null>,
  entries: OTPEntryInterface[]
) {
  const matchedEnteries = getMatchedEntries(siteName, entries);
  if (matchedEnteries) {
    return matchedEnteries.map((entry) => entry.hash);
  }

  return false;
}

function hostMatchesRule(siteHost: string, ruleHost: string): boolean {
  const normalizedSite = siteHost.trim().toLowerCase();
  const normalizedRule = ruleHost.trim().toLowerCase().replace(/^\.+/, "");
  if (!normalizedSite || !normalizedRule) {
    return false;
  }
  return (
    normalizedSite === normalizedRule ||
    normalizedSite.endsWith("." + normalizedRule)
  );
}

function isMatchedEntry(
  siteName: Array<string | null>,
  entry: OTPEntryInterface
) {
  if (!entry.issuer) {
    return false;
  }

  const issuerHostMatches = entry.issuer.split("::");
  const issuer = issuerHostMatches[0].replace(/[^0-9a-z]/gi, "").toLowerCase();

  if (!issuer) {
    return false;
  }

  const siteTitle = siteName[0] || "";
  const siteNameFromHost = siteName[1] || "";
  const siteHost = siteName[2] || "";

  if (issuerHostMatches.length > 1) {
    if (siteHost && hostMatchesRule(siteHost, issuerHostMatches[1])) {
      return true;
    }
    return false;
  }
  // site title should be more detailed
  // so we use siteTitle.indexOf(issuer)
  if (siteTitle && siteTitle.indexOf(issuer) !== -1) {
    return true;
  }

  if (siteNameFromHost && issuer.indexOf(siteNameFromHost) !== -1) {
    return true;
  }

  return false;
}

export async function getCurrentTab() {
  const currentWindow = await chrome.windows.getCurrent();
  const queryOptions = { active: true, windowId: currentWindow.id };
  // `tab` will either be a `tabs.Tab` instance or `undefined`.
  const [tab] = await chrome.tabs.query(queryOptions);
  return tab;
}

interface TabWithIdAndURL extends chrome.tabs.Tab {
  id: number;
  url: string;
}

export function okToInjectContentScript(
  tab?: chrome.tabs.Tab
): tab is TabWithIdAndURL {
  return Boolean(
    tab &&
      tab.id !== undefined &&
      tab.url !== undefined &&
      (tab.url.startsWith("https://") ||
        tab.url.startsWith("http://") ||
        tab.url.startsWith("file://"))
  );
}

/**
 * Inject content script into the active tab and start QR capture overlay.
 * Reports user-visible errors via callbacks instead of failing silently on
 * browser-internal or restricted pages.
 */
export async function startTabQrCapture(options: {
  onAlert: (message: string) => void;
  onConfirmLocalFile: () => Promise<boolean>;
  unsupportedMessage: string;
  captureFailedMessage: string;
}): Promise<void> {
  const tab = await getCurrentTab();
  if (!okToInjectContentScript(tab)) {
    options.onAlert(options.unsupportedMessage);
    return;
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["/dist/content.js"],
    });
    await chrome.scripting.insertCSS({
      target: { tabId: tab.id },
      files: ["/css/content.css"],
    });
  } catch (error) {
    console.warn("Failed to inject capture script:", error);
    if (tab.url.startsWith("file:")) {
      if (await options.onConfirmLocalFile()) {
        window.open("import.html?QrImport", "_blank");
      }
      return;
    }
    options.onAlert(options.unsupportedMessage);
    return;
  }

  chrome.runtime.sendMessage({ action: "updateContentTab", data: tab });
  chrome.tabs.sendMessage(tab.id, { action: "capture" }, (result) => {
    if (chrome.runtime.lastError || result !== "beginCapture") {
      options.onAlert(options.captureFailedMessage);
    } else {
      window.close();
    }
  });
}
