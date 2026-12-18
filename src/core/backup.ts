import * as v from "valibot";
import {
  MAX_PBKDF2_ITERATIONS,
  MIN_PBKDF2_ITERATIONS,
  decryptAccount,
  encryptAccount,
  unlockVaultWithPassword,
} from "./crypto";
import { parseGoogleMigrationUri } from "./migration";
import {
  inferOtpTypeFromSecret,
  isValidSecretForType,
  normalizeOtpAlgorithm,
  normalizeOtpType,
} from "./otp";
import { formatOtpAuthUri, parseOtpAuthUri } from "./otpauth";
import type {
  EncryptedAccountRecord,
  EncryptedBackupPayload,
  OtpAccount,
  PlainAccountRecord,
  VaultKeyRecord,
  VaultSessionKey,
} from "./types";

const VaultKeyRecordSchema = v.object({
  dataType: v.literal("Key"),
  version: v.literal(4),
  id: v.string(),
  kdf: v.literal("PBKDF2-SHA256"),
  iterations: v.pipe(
    v.number(),
    v.integer(),
    v.minValue(MIN_PBKDF2_ITERATIONS),
    v.maxValue(MAX_PBKDF2_ITERATIONS),
  ),
  salt: v.string(),
  verifierIv: v.string(),
  verifierCiphertext: v.string(),
});

const EncryptedAccountRecordSchema = v.object({
  dataType: v.literal("EncOTPStorage"),
  version: v.literal(4),
  keyId: v.string(),
  iv: v.string(),
  ciphertext: v.string(),
  index: v.number(),
});

const EncryptedBackupPayloadSchema = v.object({
  format: v.literal("tiny2fa-v4-encrypted"),
  version: v.literal(4),
  exportedAt: v.optional(v.string()),
  key: VaultKeyRecordSchema,
  entries: v.record(v.string(), EncryptedAccountRecordSchema),
});

const LegacyPlainEntrySchema = v.object({
  hash: v.optional(v.string()),
  id: v.optional(v.string()),
  secret: v.string(),
  issuer: v.optional(v.string()),
  account: v.optional(v.string()),
  type: v.optional(v.union([v.string(), v.number()])),
  algorithm: v.optional(v.union([v.string(), v.number()])),
  digits: v.optional(v.union([v.number(), v.string()])),
  period: v.optional(v.union([v.number(), v.string()])),
  counter: v.optional(v.union([v.number(), v.string()])),
  index: v.optional(v.number()),
  pinned: v.optional(v.boolean()),
  encrypted: v.optional(v.boolean()),
});

export type BackupParseResult =
  | {
      kind: "accounts";
      accounts: OtpAccount[];
      failedCount: number;
    }
  | {
      kind: "needs_password";
      payload: EncryptedBackupPayload;
    }
  | {
      kind: "error";
      reason:
        | "invalid_format"
        | "unsupported_legacy_encrypted"
        | "wrong_password";
    };

export function toPlainAccountRecord(account: OtpAccount): PlainAccountRecord {
  const record: PlainAccountRecord = {
    dataType: "OTPStorage",
    hash: account.id,
    type: account.type,
    secret: account.secret,
    index: account.index,
    encrypted: false,
  };
  if (account.issuer) {
    record.issuer = account.issuer;
  }
  if (account.account) {
    record.account = account.account;
  }
  if (account.algorithm !== "SHA1") {
    record.algorithm = account.algorithm;
  }
  if (account.digits !== 6) {
    record.digits = account.digits;
  }
  if (
    (account.type === "totp" || account.type === "hex") &&
    account.period !== 30
  ) {
    record.period = account.period;
  }
  if (account.type === "hotp" || account.type === "hhex") {
    record.counter = account.counter;
  }
  if (account.pinned) {
    record.pinned = true;
  }
  return record;
}

export function serializePlainJsonBackup(accounts: OtpAccount[]): string {
  const out: Record<string, PlainAccountRecord> = {};
  for (const account of accounts) {
    out[account.id] = toPlainAccountRecord(account);
  }
  return JSON.stringify(out, null, 2).replace(/\n/g, "\r\n");
}

export async function serializeEncryptedJsonBackup(
  accounts: OtpAccount[],
  keyRecord: VaultKeyRecord,
  sessionKey: VaultSessionKey,
): Promise<string> {
  const entries: Record<string, EncryptedAccountRecord> = {};
  for (const account of accounts) {
    entries[account.id] = await encryptAccount(account, sessionKey);
  }
  const payload: EncryptedBackupPayload = {
    format: "tiny2fa-v4-encrypted",
    version: 4,
    exportedAt: new Date().toISOString(),
    key: keyRecord,
    entries,
  };
  return JSON.stringify(payload, null, 2).replace(/\n/g, "\r\n");
}

export function serializeOtpAuthLinesBackup(accounts: OtpAccount[]): string {
  const lines: string[] = [];
  for (const account of accounts) {
    const uri = formatOtpAuthUri(account);
    if (uri) {
      lines.push(uri);
    }
  }
  return lines.join("\r\n");
}

export function hasNonOtpAuthAccounts(accounts: OtpAccount[]): boolean {
  return accounts.some((a) => a.type === "battle" || a.type === "steam");
}

export function parseOtpAuthLines(text: string): {
  accounts: OtpAccount[];
  failedCount: number;
} {
  const queue = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const accounts: OtpAccount[] = [];
  let failedCount = 0;

  for (let i = 0; i < queue.length; i++) {
    const line = queue[i] ?? "";
    if (/^otpauth-migration:/i.test(line)) {
      const expanded = parseGoogleMigrationUri(line);
      if (expanded.length === 0) {
        failedCount++;
      } else {
        queue.push(...expanded);
      }
      continue;
    }

    if (!/^otpauth:/i.test(line)) {
      continue;
    }

    const parsed = parseOtpAuthUri(line);
    if (parsed.ok) {
      accounts.push(parsed.account);
    } else {
      failedCount++;
    }
  }

  return { accounts, failedCount };
}

export async function decryptV4Backup(
  payload: EncryptedBackupPayload,
  password: string,
): Promise<BackupParseResult> {
  const sessionKey = await unlockVaultWithPassword(password, payload.key);
  if (!sessionKey) {
    return { kind: "error", reason: "wrong_password" };
  }

  const accounts: OtpAccount[] = [];
  let failedCount = 0;

  for (const record of Object.values(payload.entries)) {
    const decrypted = await decryptAccount(record, sessionKey);
    if (decrypted) {
      accounts.push(decrypted);
    } else {
      failedCount++;
    }
  }

  accounts.sort((a, b) => a.index - b.index);
  return { kind: "accounts", accounts, failedCount };
}

export async function parseBackupInput(
  rawText: string,
  password?: string,
): Promise<BackupParseResult> {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { kind: "error", reason: "invalid_format" };
  }

  if (trimmed.startsWith("{")) {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(trimmed);
    } catch {
      return { kind: "error", reason: "invalid_format" };
    }

    // 1. Tiny2FA v4 encrypted backup
    const v4Result = v.safeParse(EncryptedBackupPayloadSchema, parsedJson);
    if (v4Result.success) {
      const payload: EncryptedBackupPayload = {
        ...v4Result.output,
        exportedAt: v4Result.output.exportedAt ?? new Date().toISOString(),
      };
      if (!password) {
        return { kind: "needs_password", payload };
      }
      return decryptV4Backup(payload, password);
    }

    if (
      !parsedJson ||
      typeof parsedJson !== "object" ||
      Array.isArray(parsedJson)
    ) {
      return { kind: "error", reason: "invalid_format" };
    }

    // 2. Plain JSON backup (compatible with original Authenticator v8.0.1 & Tiny2FA plain export)
    const obj = parsedJson as Record<string, unknown>;
    const accounts: OtpAccount[] = [];
    let failedCount = 0;
    let sawLegacyEncrypted = false;

    for (const [key, value] of Object.entries(obj)) {
      if (
        key === "key" ||
        key === "UserSettings" ||
        !value ||
        typeof value !== "object"
      ) {
        continue;
      }

      const rec = value as Record<string, unknown>;
      if (rec.dataType === "Key") {
        continue;
      }
      if (rec.dataType === "EncOTPStorage" || rec.encrypted === true) {
        sawLegacyEncrypted = true;
        continue;
      }

      const validated = v.safeParse(LegacyPlainEntrySchema, rec);
      if (!validated.success) {
        failedCount++;
        continue;
      }

      const item = validated.output;
      const inferred = inferOtpTypeFromSecret(
        item.secret,
        normalizeOtpType(item.type),
      );
      if (!isValidSecretForType(inferred.secret, inferred.type)) {
        failedCount++;
        continue;
      }

      const rawDigits = Number(item.digits ?? 6);
      const digits =
        Number.isInteger(rawDigits) && rawDigits >= 1 && rawDigits <= 10
          ? rawDigits
          : 6;
      const rawPeriod = Number(item.period ?? 30);
      const period =
        Number.isFinite(rawPeriod) && rawPeriod > 0 && rawPeriod <= 3600
          ? Math.floor(rawPeriod)
          : 30;
      const rawCounter = Number(item.counter ?? 0);
      const counter =
        Number.isInteger(rawCounter) && rawCounter >= 0 ? rawCounter : 0;

      const candidateId = item.hash ?? item.id ?? key;
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          candidateId,
        );

      accounts.push({
        id: isUuid ? candidateId : crypto.randomUUID(),
        type: inferred.type,
        issuer: (item.issuer ?? "").trim(),
        account: (item.account ?? "").trim(),
        secret: inferred.secret,
        algorithm: normalizeOtpAlgorithm(item.algorithm),
        digits: inferred.type === "battle" ? 8 : digits,
        period:
          inferred.type === "totp" || inferred.type === "hex" ? period : 30,
        counter,
        pinned: Boolean(item.pinned),
        index: typeof item.index === "number" ? item.index : accounts.length,
      });
    }

    if (accounts.length === 0 && sawLegacyEncrypted) {
      return { kind: "error", reason: "unsupported_legacy_encrypted" };
    }

    if (accounts.length === 0) {
      return { kind: "error", reason: "invalid_format" };
    }

    accounts.sort((a, b) => a.index - b.index);
    return { kind: "accounts", accounts, failedCount };
  }

  // 3. otpauth:// or otpauth-migration:// text lines
  const linesResult = parseOtpAuthLines(trimmed);
  if (linesResult.accounts.length === 0) {
    return { kind: "error", reason: "invalid_format" };
  }

  return {
    kind: "accounts",
    accounts: linesResult.accounts,
    failedCount: linesResult.failedCount,
  };
}
