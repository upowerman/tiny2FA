import {
  decodeHex,
  encodeBase32,
  inferOtpTypeFromSecret,
  isValidSecretForType,
  normalizeOtpAlgorithm,
  parseKnownOtpType,
} from "./otp";
import type { OtpAccount, OtpAlgorithm, OtpType } from "./types";

export type ParseOtpAuthResult =
  | { ok: true; account: OtpAccount }
  | { ok: false; reason: "invalid_uri" | "invalid_secret"; secret?: string };

function decodeQueryValue(raw: string): string {
  const plusToSpace = raw.replace(/\+/g, " ");
  try {
    return decodeURIComponent(plusToSpace);
  } catch {
    return plusToSpace;
  }
}

export function parseOtpAuthUri(rawUri: string): ParseOtpAuthResult {
  const trimmed = rawUri.trim();
  if (!/^otpauth:\/\//i.test(trimmed)) {
    return { ok: false, reason: "invalid_uri" };
  }

  const withoutScheme = trimmed.slice("otpauth://".length);
  const slashIdx = withoutScheme.indexOf("/");
  if (slashIdx === -1) {
    return { ok: false, reason: "invalid_uri" };
  }

  const requestedType = parseKnownOtpType(withoutScheme.slice(0, slashIdx));
  if (!requestedType) {
    return { ok: false, reason: "invalid_uri" };
  }
  const rest = withoutScheme.slice(slashIdx + 1);
  const queryIdx = rest.indexOf("?");
  if (queryIdx === -1) {
    return { ok: false, reason: "invalid_uri" };
  }

  let label = rest.slice(0, queryIdx);
  const parameterPart = rest.slice(queryIdx + 1);
  if (!parameterPart) {
    return { ok: false, reason: "invalid_uri" };
  }

  let secret = "";
  let account = "";
  let issuer = "";
  let algorithm: OtpAlgorithm = "SHA1";
  let period = 30;
  let digits = 6;
  let counter = 0;

  try {
    label = decodeURIComponent(label);
  } catch {
    // Keep raw label on malformed percent-encoding
  }

  const colonIdx = label.indexOf(":");
  if (colonIdx !== -1) {
    issuer = label.slice(0, colonIdx);
    account = label.slice(colonIdx + 1);
  } else {
    account = label;
  }

  for (const item of parameterPart.split("&")) {
    if (!item) {
      continue;
    }
    const eqIdx = item.indexOf("=");
    const key = (eqIdx === -1 ? item : item.slice(0, eqIdx)).toLowerCase();
    const rawVal = eqIdx === -1 ? "" : item.slice(eqIdx + 1);

    if (key === "secret") {
      try {
        secret = decodeURIComponent(rawVal).replace(/\s+/g, "");
      } catch {
        secret = rawVal.replace(/\s+/g, "");
      }
    } else if (key === "issuer") {
      const parsedIssuer = decodeQueryValue(rawVal).trim();
      if (parsedIssuer) {
        issuer = parsedIssuer;
      }
    } else if (key === "counter") {
      const parsed = Number(rawVal);
      if (Number.isInteger(parsed) && parsed >= 0) {
        counter = parsed;
      }
    } else if (key === "period") {
      const parsed = Number(rawVal);
      if (Number.isFinite(parsed) && parsed > 0 && parsed <= 3600) {
        period = Math.floor(parsed);
      }
    } else if (key === "digits") {
      const parsed = Number(rawVal);
      if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 10) {
        digits = parsed;
      }
    } else if (key === "algorithm") {
      algorithm = normalizeOtpAlgorithm(rawVal);
    }
  }

  if (!secret) {
    return { ok: false, reason: "invalid_uri" };
  }

  const inferred = inferOtpTypeFromSecret(secret, requestedType);
  if (
    !inferred.secret ||
    !isValidSecretForType(inferred.secret, inferred.type)
  ) {
    return { ok: false, reason: "invalid_secret", secret };
  }

  return {
    ok: true,
    account: {
      id: crypto.randomUUID(),
      type: inferred.type,
      issuer: issuer.trim(),
      account: account.trim(),
      secret: inferred.secret,
      algorithm,
      digits: inferred.type === "battle" ? 8 : digits,
      period: inferred.type === "totp" || inferred.type === "hex" ? period : 30,
      counter,
      pinned: false,
      index: 0,
    },
  };
}

export function formatOtpAuthUri(entry: OtpAccount): string | null {
  let schemeType: "totp" | "hotp";
  if (entry.type === "totp" || entry.type === "hex") {
    schemeType = "totp";
  } else if (entry.type === "hotp" || entry.type === "hhex") {
    schemeType = "hotp";
  } else {
    return null;
  }

  const cleanIssuer = entry.issuer.split("::")[0]?.trim() ?? "";
  const cleanAccount = entry.account.trim();
  const encodedIssuer = encodeURIComponent(cleanIssuer);
  const encodedAccount = encodeURIComponent(cleanAccount);

  let label = encodedAccount;
  if (cleanIssuer) {
    label = `${encodedIssuer}:${encodedAccount}`;
  } else if (cleanAccount.includes(":")) {
    label = `:${encodedAccount}`;
  }

  let exportSecret = entry.secret;
  if (entry.type === "hex" || entry.type === "hhex") {
    try {
      exportSecret = encodeBase32(decodeHex(entry.secret));
    } catch {
      return null;
    }
  }

  const params: string[] = [`secret=${encodeURIComponent(exportSecret)}`];
  if (cleanIssuer) {
    params.push(`issuer=${encodedIssuer}`);
  }
  if (schemeType === "hotp") {
    params.push(`counter=${entry.counter}`);
  } else if (entry.period !== 30) {
    params.push(`period=${entry.period}`);
  }
  if (entry.digits !== 6) {
    params.push(`digits=${entry.digits}`);
  }
  if (entry.algorithm !== "SHA1") {
    params.push(`algorithm=${entry.algorithm}`);
  }

  return `otpauth://${schemeType}/${label}?${params.join("&")}`;
}

export function supportsQrExport(type: OtpType): boolean {
  return type !== "battle" && type !== "steam";
}
