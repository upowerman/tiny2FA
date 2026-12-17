export function t(
  key: string,
  fallback?: string,
  substitutions?: string | string[],
): string {
  try {
    const msg = chrome.i18n?.getMessage(key, substitutions);
    if (msg) {
      return msg;
    }
  } catch {
    // Fallback outside extension context
  }
  return fallback ?? key;
}
