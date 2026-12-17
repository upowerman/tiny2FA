export function t(key: string, fallback?: string): string {
  try {
    const msg = chrome.i18n?.getMessage(key);
    if (msg) {
      return msg;
    }
  } catch {
    // Fallback outside extension context
  }
  return fallback ?? key;
}

export function isZhLocale(): boolean {
  try {
    const lang = chrome.i18n?.getUILanguage?.() || navigator.language || "";
    return lang.toLowerCase().startsWith("zh");
  } catch {
    return false;
  }
}
