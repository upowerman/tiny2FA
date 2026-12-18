import type { OtpAccount, SiteContext } from "./types";

const SECOND_LEVEL_TLDS = new Set(["com", "net", "org", "edu", "gov", "co"]);

export function extractSiteContext(
  url: string | null | undefined,
  title: string | null | undefined,
): SiteContext {
  const normalizedTitle = title
    ? title.replace(/[^a-z0-9]/gi, "").toLowerCase()
    : null;

  if (!url) {
    return { title: normalizedTitle, domainName: null, hostname: null };
  }

  let hostname: string;
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return { title: normalizedTitle, domainName: null, hostname: null };
  }

  let domainName = "";
  if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname) || !hostname.includes(".")) {
    domainName = hostname;
  } else {
    const parts = hostname.split(".");
    if (parts.length === 2) {
      domainName = parts[0] ?? "";
    } else if (parts.length > 2) {
      const sld = parts[parts.length - 2] ?? "";
      domainName = SECOND_LEVEL_TLDS.has(sld)
        ? (parts[parts.length - 3] ?? "")
        : sld;
    }
  }

  domainName = domainName.replace(/-/g, "").toLowerCase();

  return {
    title: normalizedTitle,
    domainName: domainName || null,
    hostname: hostname || null,
  };
}

export function hostMatchesRule(siteHost: string, ruleHost: string): boolean {
  const normalizedSite = siteHost.trim().toLowerCase();
  const normalizedRule = ruleHost.trim().toLowerCase().replace(/^\.+/, "");
  if (!normalizedSite || !normalizedRule) {
    return false;
  }
  return (
    normalizedSite === normalizedRule ||
    normalizedSite.endsWith(`.${normalizedRule}`)
  );
}

export interface DomainMatchOptions {
  /**
   * When true (e.g. keyboard autofill), never match against page `<title>` and
   * require strict host/domain matching to prevent phishing pages from
   * triggering OTP autofill via spoofed titles.
   */
  strictHostOnly?: boolean;
}

export function isAccountMatchedForSite(
  site: SiteContext,
  account: Pick<OtpAccount, "issuer">,
  options?: DomainMatchOptions,
): boolean {
  if (!account.issuer) {
    return false;
  }

  const parts = account.issuer.split("::");
  const issuerName = (parts[0] ?? "").replace(/[^0-9a-z]/gi, "").toLowerCase();
  if (!issuerName) {
    return false;
  }

  if (parts.length > 1) {
    const hostRule = parts[1] ?? "";
    return Boolean(site.hostname && hostMatchesRule(site.hostname, hostRule));
  }

  if (options?.strictHostOnly) {
    return Boolean(
      site.domainName &&
        site.domainName.length >= 2 &&
        issuerName === site.domainName,
    );
  }

  if (site.domainName) {
    if (issuerName === site.domainName) {
      return true;
    }
    if (site.domainName.length >= 3 && issuerName.includes(site.domainName)) {
      return true;
    }
  }

  if (issuerName.length >= 3 && site.title?.includes(issuerName)) {
    return true;
  }

  return false;
}

export function matchAccountsForSite(
  site: SiteContext,
  accounts: OtpAccount[],
  options?: DomainMatchOptions,
): OtpAccount[] {
  if (options?.strictHostOnly) {
    if (!site.hostname) {
      return [];
    }
  } else if (!site.hostname && !site.title) {
    return [];
  }
  return accounts.filter((account) =>
    isAccountMatchedForSite(site, account, options),
  );
}
