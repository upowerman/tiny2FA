export type ParseOtpAuthResult =
  | { ok: true; entry: RawOTPStorage }
  | { ok: false; reason: "invalid_uri" | "invalid_secret"; secret?: string };

export function parseOtpAuthUri(rawUri: string): ParseOtpAuthResult {
  const trimmed = rawUri.trim();
  if (!trimmed.startsWith("otpauth://")) {
    return { ok: false, reason: "invalid_uri" };
  }

  const withoutScheme = trimmed.slice("otpauth://".length);
  const slashIdx = withoutScheme.indexOf("/");
  if (slashIdx === -1) {
    return { ok: false, reason: "invalid_uri" };
  }

  let type = withoutScheme.slice(0, slashIdx).toLowerCase();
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
  let account: string | undefined;
  let issuer: string | undefined;
  let algorithm: string | undefined;
  let period: number | undefined;
  let digits: number | undefined;
  let counter = 0;

  try {
    label = decodeURIComponent(label);
  } catch (error) {
    console.error(error);
  }

  const colonIdx = label.indexOf(":");
  if (colonIdx !== -1) {
    issuer = label.slice(0, colonIdx);
    account = label.slice(colonIdx + 1);
  } else {
    account = label;
  }

  const parameters = parameterPart.split("&");
  for (const item of parameters) {
    if (!item) {
      continue;
    }
    const eqIdx = item.indexOf("=");
    const key = (eqIdx === -1 ? item : item.slice(0, eqIdx)).toLowerCase();
    const rawVal = eqIdx === -1 ? "" : item.slice(eqIdx + 1);

    if (key === "secret") {
      try {
        secret = decodeURIComponent(rawVal).replace(/\s/g, "");
      } catch {
        secret = rawVal.replace(/\s/g, "");
      }
    } else if (key === "issuer") {
      try {
        issuer = decodeURIComponent(rawVal);
      } catch {
        issuer = rawVal;
      }
      issuer = issuer.replace(/\+/g, " ");
    } else if (key === "counter") {
      const parsedCounter = Number(rawVal);
      if (Number.isInteger(parsedCounter) && parsedCounter >= 0) {
        counter = parsedCounter;
      }
    } else if (key === "period") {
      const parsedPeriod = Number(rawVal);
      if (
        Number.isFinite(parsedPeriod) &&
        parsedPeriod > 0 &&
        parsedPeriod <= 3600
      ) {
        period = Math.floor(parsedPeriod);
      }
    } else if (key === "digits") {
      const parsedDigits = Number(rawVal);
      digits =
        Number.isInteger(parsedDigits) &&
        parsedDigits >= 1 &&
        parsedDigits <= 10
          ? parsedDigits
          : 6;
    } else if (key === "algorithm") {
      algorithm = rawVal;
    }
  }

  if (!secret) {
    return { ok: false, reason: "invalid_uri" };
  }

  if (!/^[0-9a-f]+$/i.test(secret) && !/^[2-7a-z]+=*$/i.test(secret)) {
    return { ok: false, reason: "invalid_secret", secret };
  }

  if (
    !/^[2-7a-z]+=*$/i.test(secret) &&
    /^[0-9a-f]+$/i.test(secret) &&
    type === "totp"
  ) {
    type = "hex";
  } else if (
    !/^[2-7a-z]+=*$/i.test(secret) &&
    /^[0-9a-f]+$/i.test(secret) &&
    type === "hotp"
  ) {
    type = "hhex";
  }

  const hash = crypto.randomUUID();
  const entry: RawOTPStorage = {
    account,
    hash,
    issuer,
    secret,
    type,
    encrypted: false,
    index: 0,
    counter,
    pinned: false,
  };

  if (period) {
    entry.period = period;
  }
  if (digits) {
    entry.digits = digits;
  }
  if (algorithm) {
    entry.algorithm = algorithm;
  }

  return { ok: true, entry };
}
