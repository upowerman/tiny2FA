import type { OtpAlgorithm, OtpType } from "./types";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEAM_ALPHABET = "23456789BCDFGHJKMNPQRTVWXY";

const VALID_TYPES: ReadonlySet<OtpType> = new Set([
  "totp",
  "hotp",
  "hex",
  "hhex",
  "battle",
  "steam",
]);

const LEGACY_TYPE_BY_NUM: Record<number, OtpType> = {
  1: "totp",
  2: "hotp",
  3: "battle",
  4: "steam",
  5: "hex",
  6: "hhex",
};

const VALID_ALGORITHMS: ReadonlySet<OtpAlgorithm> = new Set([
  "SHA1",
  "SHA256",
  "SHA512",
]);

const LEGACY_ALG_BY_NUM: Record<number, OtpAlgorithm> = {
  1: "SHA1",
  2: "SHA256",
  3: "SHA512",
};

export function parseKnownOtpType(input: unknown): OtpType | null {
  if (typeof input === "number" && LEGACY_TYPE_BY_NUM[input]) {
    return LEGACY_TYPE_BY_NUM[input];
  }
  if (typeof input === "string") {
    const lower = input.trim().toLowerCase() as OtpType;
    if (VALID_TYPES.has(lower)) {
      return lower;
    }
    const asNum = Number(input);
    if (!Number.isNaN(asNum) && LEGACY_TYPE_BY_NUM[asNum]) {
      return LEGACY_TYPE_BY_NUM[asNum];
    }
  }
  return null;
}

export function normalizeOtpType(input: unknown): OtpType {
  return parseKnownOtpType(input) ?? "totp";
}

export function normalizeOtpAlgorithm(input: unknown): OtpAlgorithm {
  if (typeof input === "number" && LEGACY_ALG_BY_NUM[input]) {
    return LEGACY_ALG_BY_NUM[input];
  }
  if (typeof input === "string") {
    const normalized = input.trim().toUpperCase().replace(/-/g, "");
    if (VALID_ALGORITHMS.has(normalized as OtpAlgorithm)) {
      return normalized as OtpAlgorithm;
    }
    const asNum = Number(input);
    if (!Number.isNaN(asNum) && LEGACY_ALG_BY_NUM[asNum]) {
      return LEGACY_ALG_BY_NUM[asNum];
    }
  }
  return "SHA1";
}

export function isBase32Secret(secret: string): boolean {
  try {
    decodeBase32(secret);
    return true;
  } catch {
    return false;
  }
}

export function isHexSecret(secret: string): boolean {
  try {
    decodeHex(secret);
    return true;
  } catch {
    return false;
  }
}

export function isValidSecret(secret: string): boolean {
  return isBase32Secret(secret) || isHexSecret(secret);
}

export function isValidSecretForType(secret: string, type: OtpType): boolean {
  if (type === "hex" || type === "hhex") {
    return isHexSecret(secret);
  }
  return isBase32Secret(secret);
}

export function inferOtpTypeFromSecret(
  secret: string,
  requestedType: OtpType,
): { secret: string; type: OtpType } {
  const cleaned = secret.replace(/\s+/g, "");
  if (/^(blz-|bliz-)/i.test(cleaned)) {
    return {
      secret: cleaned.replace(/^(blz-|bliz-)/i, ""),
      type: "battle",
    };
  }
  if (/^stm-/i.test(cleaned)) {
    return {
      secret: cleaned.replace(/^stm-/i, ""),
      type: "steam",
    };
  }
  if (!isBase32Secret(cleaned) && isHexSecret(cleaned)) {
    if (requestedType === "totp") {
      return { secret: cleaned, type: "hex" };
    }
    if (requestedType === "hotp") {
      return { secret: cleaned, type: "hhex" };
    }
  }
  return { secret: cleaned, type: requestedType };
}

export function decodeBase32(base32: string): Uint8Array {
  const cleaned = base32.replace(/\s+/g, "").toUpperCase();
  if (!cleaned) {
    throw new Error("Empty Base32 string");
  }

  let paddingCount = 0;
  for (let i = cleaned.length - 1; i >= 0 && cleaned[i] === "="; i--) {
    paddingCount++;
  }
  if (![0, 1, 3, 4, 6].includes(paddingCount)) {
    throw new Error("Invalid Base32 padding");
  }

  const dataPart = cleaned.slice(0, cleaned.length - paddingCount);
  if (dataPart.includes("=")) {
    throw new Error("Invalid Base32 string");
  }

  const out: number[] = [];
  let buffer = 0;
  let bitsLeft = 0;

  for (let i = 0; i < dataPart.length; i++) {
    const ch = dataPart.charAt(i);
    const val = BASE32_ALPHABET.indexOf(ch);
    if (val === -1) {
      throw new Error(`Invalid Base32 character: ${ch}`);
    }
    buffer = (buffer << 5) | val;
    bitsLeft += 5;
    if (bitsLeft >= 8) {
      bitsLeft -= 8;
      out.push((buffer >>> bitsLeft) & 0xff);
    }
  }

  if (out.length === 0) {
    throw new Error("Invalid Base32 string");
  }

  return new Uint8Array(out);
}

export function encodeBase32(bytes: Uint8Array): string {
  let result = "";
  let buffer = 0;
  let bitsLeft = 0;

  for (let i = 0; i < bytes.length; i++) {
    buffer = (buffer << 8) | (bytes[i] ?? 0);
    bitsLeft += 8;
    while (bitsLeft >= 5) {
      bitsLeft -= 5;
      result += BASE32_ALPHABET.charAt((buffer >>> bitsLeft) & 0x1f);
    }
  }

  if (bitsLeft > 0) {
    result += BASE32_ALPHABET.charAt((buffer << (5 - bitsLeft)) & 0x1f);
  }

  const padLen = (8 - (result.length % 8)) % 8;
  return result + "=".repeat(padLen);
}

export function decodeHex(hex: string): Uint8Array {
  const cleaned = hex.replace(/\s+/g, "");
  if (!cleaned || cleaned.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(cleaned)) {
    throw new Error("Invalid Hex string");
  }
  const bytes = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < cleaned.length; i += 2) {
    bytes[i / 2] = Number.parseInt(cleaned.slice(i, i + 2), 16);
  }
  return bytes;
}

function counterToBytes(counter: number): Uint8Array {
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  view.setUint32(0, high, false);
  view.setUint32(4, low, false);
  return new Uint8Array(buf);
}

function toWebCryptoHash(
  algorithm: OtpAlgorithm,
): "SHA-1" | "SHA-256" | "SHA-512" {
  switch (algorithm) {
    case "SHA256":
      return "SHA-256";
    case "SHA512":
      return "SHA-512";
    default:
      return "SHA-1";
  }
}

function formatSteamCode(codeInt: number): string {
  let num = codeInt;
  let output = "";
  for (let i = 0; i < 5; i++) {
    output += STEAM_ALPHABET.charAt(num % STEAM_ALPHABET.length);
    num = Math.floor(num / STEAM_ALPHABET.length);
  }
  return output;
}

export function isCounterBased(type: OtpType): boolean {
  return type === "hotp" || type === "hhex";
}

export function getRemainingSeconds(
  period: number,
  nowMs = Date.now(),
  clockOffsetSec = 0,
): number {
  const safePeriod = period > 0 ? period : 30;
  const epoch = Math.floor(nowMs / 1000) + Math.trunc(clockOffsetSec);
  const elapsed = ((epoch % safePeriod) + safePeriod) % safePeriod;
  return safePeriod - elapsed;
}

export interface GenerateOtpParams {
  type: OtpType;
  secret: string;
  counter?: number;
  period?: number;
  digits?: number;
  algorithm?: OtpAlgorithm;
  clockOffsetSec?: number;
  nowMs?: number;
}

export async function generateOtpCode(
  params: GenerateOtpParams,
): Promise<string> {
  const {
    type,
    secret,
    counter = 0,
    period = 30,
    algorithm = "SHA1",
    clockOffsetSec = 0,
    nowMs = Date.now(),
  } = params;

  let digits = params.digits ?? 6;
  let isSteam = false;
  let keyBytes: Uint8Array;

  switch (type) {
    case "hex":
    case "hhex":
      keyBytes = decodeHex(secret);
      break;
    case "battle":
      keyBytes = decodeBase32(secret);
      digits = 8;
      break;
    case "steam":
      keyBytes = decodeBase32(secret);
      isSteam = true;
      break;
    default:
      keyBytes = decodeBase32(secret);
      break;
  }

  const safePeriod = period > 0 ? period : 30;
  const effectiveCounter = isCounterBased(type)
    ? counter
    : Math.floor(
        (Math.floor(nowMs / 1000) + Math.trunc(clockOffsetSec)) / safePeriod,
      );

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes as BufferSource,
    { name: "HMAC", hash: { name: toWebCryptoHash(algorithm) } },
    false,
    ["sign"],
  );

  const signature = new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      cryptoKey,
      counterToBytes(effectiveCounter) as BufferSource,
    ),
  );

  const lastByte = signature[signature.length - 1] ?? 0;
  const offset = lastByte & 0x0f;
  const binaryCode =
    (((signature[offset] ?? 0) & 0x7f) << 24) |
    (((signature[offset + 1] ?? 0) & 0xff) << 16) |
    (((signature[offset + 2] ?? 0) & 0xff) << 8) |
    ((signature[offset + 3] ?? 0) & 0xff);

  if (isSteam) {
    return formatSteamCode(binaryCode);
  }

  const safeDigits = Math.min(10, Math.max(1, digits));
  const mod = 10 ** safeDigits;
  return (binaryCode % mod).toString().padStart(safeDigits, "0");
}
