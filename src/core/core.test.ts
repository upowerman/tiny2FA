import { describe, expect, it } from "vitest";
import {
  decryptV4Backup,
  parseBackupInput,
  serializeEncryptedJsonBackup,
  serializeOtpAuthLinesBackup,
  serializePlainJsonBackup,
} from "./backup";
import {
  MAX_PBKDF2_ITERATIONS,
  MIN_PBKDF2_ITERATIONS,
  bytesToBase64,
  createVaultKey,
  decryptAccount,
  encryptAccount,
  unlockVaultWithPassword,
} from "./crypto";
import {
  extractSiteContext,
  hostMatchesRule,
  matchAccountsForSite,
} from "./domain";
import { parseGoogleMigrationUri } from "./migration";
import {
  decodeBase32,
  decodeHex,
  encodeBase32,
  generateOtpCode,
  getRemainingSeconds,
  isBase32Secret,
  isHexSecret,
  isValidSecret,
  isValidSecretForType,
  normalizeOtpAlgorithm,
  normalizeOtpType,
} from "./otp";
import { formatOtpAuthUri, parseOtpAuthUri } from "./otpauth";
import type { OtpAccount } from "./types";

function encodeVarint(value: number): number[] {
  const bytes: number[] = [];
  let v = value >>> 0;
  while (v >= 0x80) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v);
  return bytes;
}

function encodeLengthDelimited(fieldNumber: number, data: number[]): number[] {
  return [(fieldNumber << 3) | 2, ...encodeVarint(data.length), ...data];
}

function encodeVarintField(fieldNumber: number, value: number): number[] {
  return [(fieldNumber << 3) | 0, ...encodeVarint(value)];
}

const SAMPLE_ACCOUNT: OtpAccount = {
  id: "11111111-1111-4111-8111-111111111111",
  type: "totp",
  issuer: "GitHub",
  account: "alice@example.com",
  secret: "JBSWY3DPEHPK3PXP",
  algorithm: "SHA1",
  digits: 6,
  period: 30,
  counter: 0,
  pinned: true,
  index: 0,
};

describe("core/otp (RFC 4226 & RFC 6238 native Web Crypto)", () => {
  it("matches RFC 4226 HOTP test vectors", async () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // "12345678901234567890"
    expect(
      await generateOtpCode({ type: "hotp", secret, counter: 0, digits: 6 }),
    ).toBe("755224");
    expect(
      await generateOtpCode({ type: "hotp", secret, counter: 1, digits: 6 }),
    ).toBe("287082");
    expect(
      await generateOtpCode({ type: "hotp", secret, counter: 9, digits: 6 }),
    ).toBe("520489");
  });

  it("matches RFC 6238 TOTP SHA-1 / SHA-256 / SHA-512 test vectors", async () => {
    // 59s timestamp with 30s period -> counter = 1
    expect(
      await generateOtpCode({
        type: "totp",
        secret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
        digits: 8,
        period: 30,
        algorithm: "SHA1",
        nowMs: 59_000,
      }),
    ).toBe("94287082");

    // 32-byte ASCII "12345678901234567890123456789012"
    const sha256Secret = encodeBase32(
      new TextEncoder().encode("12345678901234567890123456789012"),
    );
    expect(
      await generateOtpCode({
        type: "totp",
        secret: sha256Secret,
        digits: 8,
        period: 30,
        algorithm: "SHA256",
        nowMs: 59_000,
      }),
    ).toBe("46119246");

    // 64-byte ASCII
    const sha512Secret = encodeBase32(
      new TextEncoder().encode(
        "1234567890123456789012345678901234567890123456789012345678901234",
      ),
    );
    expect(
      await generateOtpCode({
        type: "totp",
        secret: sha512Secret,
        digits: 8,
        period: 30,
        algorithm: "SHA512",
        nowMs: 59_000,
      }),
    ).toBe("90693936");
  });

  it("uses Math.floor for TOTP window boundaries (no 0.5s early flip)", async () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    const at29_9s = await generateOtpCode({
      type: "totp",
      secret,
      period: 30,
      nowMs: 29_900,
    });
    const at0_1s = await generateOtpCode({
      type: "totp",
      secret,
      period: 30,
      nowMs: 100,
    });
    const at30_0s = await generateOtpCode({
      type: "totp",
      secret,
      period: 30,
      nowMs: 30_000,
    });
    expect(at29_9s).toBe(at0_1s);
    expect(at30_0s).not.toBe(at29_9s);
    expect(getRemainingSeconds(30, 29_900)).toBe(1);
    expect(getRemainingSeconds(30, 30_000)).toBe(30);
  });

  it("supports Steam 5-char and Battle.net 8-digit codes", async () => {
    const steam = await generateOtpCode({
      type: "steam",
      secret: "JBSWY3DPEHPK3PXP",
      nowMs: 1_700_000_000_000,
    });
    expect(steam).toMatch(/^[23456789BCDFGHJKMNPQRTVWXY]{5}$/);

    const battle = await generateOtpCode({
      type: "battle",
      secret: "JBSWY3DPEHPK3PXP",
      nowMs: 1_700_000_000_000,
    });
    expect(battle).toMatch(/^\d{8}$/);
  });

  it("rejects invalid Base32 characters and round-trips valid bytes", () => {
    expect(() => decodeBase32("INVALID0189")).toThrow("Invalid Base32");
    expect(isBase32Secret("A=======")).toBe(false);
    expect(isValidSecret("A=======")).toBe(false);
    expect(() => decodeHex("ABC")).toThrow("Invalid Hex");
    expect(isHexSecret("ABC")).toBe(false);
    expect(isValidSecretForType("ABC", "hex")).toBe(false);
    expect(isValidSecret("00A")).toBe(false);
    const raw = new TextEncoder().encode("Hello Tiny2FA!");
    expect(decodeBase32(encodeBase32(raw))).toEqual(raw);
  });

  it("normalizes legacy numeric and string types/algorithms", () => {
    expect(normalizeOtpType(1)).toBe("totp");
    expect(normalizeOtpType(2)).toBe("hotp");
    expect(normalizeOtpType("STEAM")).toBe("steam");
    expect(normalizeOtpAlgorithm(2)).toBe("SHA256");
    expect(normalizeOtpAlgorithm("sha-512")).toBe("SHA512");
  });
});

describe("core/crypto (PBKDF2-SHA256 + AES-256-GCM)", () => {
  it("creates vault key, verifies password, and rejects wrong password", async () => {
    // Use lower iterations in unit tests for speed while testing exact PBKDF2-GCM flow
    const { keyRecord, sessionKey } = await createVaultKey(
      "my-strong-pass",
      10_000,
    );
    expect(keyRecord.version).toBe(4);
    expect(keyRecord.kdf).toBe("PBKDF2-SHA256");

    const unlocked = await unlockVaultWithPassword("my-strong-pass", keyRecord);
    expect(unlocked).toEqual(sessionKey);

    const wrong = await unlockVaultWithPassword("wrong-pass", keyRecord);
    expect(wrong).toBeNull();
  });

  it("encrypts and decrypts accounts with AEAD tamper detection", async () => {
    const { sessionKey } = await createVaultKey("secret-pass", 10_000);
    const encrypted = await encryptAccount(SAMPLE_ACCOUNT, sessionKey);
    expect(encrypted.dataType).toBe("EncOTPStorage");
    expect(encrypted.version).toBe(4);

    const restored = await decryptAccount(encrypted, sessionKey);
    expect(restored).toEqual(SAMPLE_ACCOUNT);

    // Tamper ciphertext -> AES-GCM must reject
    const tampered = {
      ...encrypted,
      ciphertext: `A${encrypted.ciphertext.slice(1)}`,
    };
    expect(await decryptAccount(tampered, sessionKey)).toBeNull();
  });

  it("fails closed when encrypting without keyId", async () => {
    await expect(
      encryptAccount(SAMPLE_ACCOUNT, { keyId: "", rawKeyBase64: "" }),
    ).rejects.toThrow();
  });

  it("rejects out-of-bounds PBKDF2 iterations to prevent DoS or KDF downgrade", async () => {
    await expect(
      createVaultKey("secret-pass", MIN_PBKDF2_ITERATIONS - 1),
    ).rejects.toThrow("Invalid PBKDF2 iterations");
    await expect(
      createVaultKey("secret-pass", MAX_PBKDF2_ITERATIONS + 1),
    ).rejects.toThrow("Invalid PBKDF2 iterations");

    const { keyRecord } = await createVaultKey("secret-pass", 10_000);
    const dosKeyRecord = { ...keyRecord, iterations: 500_000_000 };
    expect(
      await unlockVaultWithPassword("secret-pass", dosKeyRecord),
    ).toBeNull();
  });
});

describe("core/otpauth & core/migration", () => {
  it("parses and formats otpauth URIs preserving colons, HOTP counter, and period", () => {
    const res = parseOtpAuthUri(
      "otpauth://hotp/GitHub:alice:work@example.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub&counter=42&digits=8&algorithm=SHA256",
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.account.type).toBe("hotp");
    expect(res.account.issuer).toBe("GitHub");
    expect(res.account.account).toBe("alice:work@example.com");
    expect(res.account.counter).toBe(42);
    expect(res.account.digits).toBe(8);
    expect(res.account.algorithm).toBe("SHA256");

    const formatted = formatOtpAuthUri(res.account);
    expect(formatted).toBeTruthy();
    const reparsed = parseOtpAuthUri(formatted ?? "");
    expect(reparsed.ok).toBe(true);
    if (reparsed.ok) {
      expect(reparsed.account.account).toBe("alice:work@example.com");
      expect(reparsed.account.counter).toBe(42);
    }
  });

  it("decodes Google Authenticator migration URI with UTF-8 and extra query params", () => {
    const secretBytes = Array.from(new TextEncoder().encode("1234567890"));
    const accountBytes = Array.from(new TextEncoder().encode("测试账号:1"));
    const issuerBytes = Array.from(new TextEncoder().encode("示例服务"));

    const otpParam = [
      ...encodeLengthDelimited(1, secretBytes),
      ...encodeLengthDelimited(2, accountBytes),
      ...encodeLengthDelimited(3, issuerBytes),
      ...encodeVarintField(4, 2), // SHA256
      ...encodeVarintField(5, 2), // 8 digits
      ...encodeVarintField(6, 1), // HOTP
      ...encodeVarintField(7, 7), // counter = 7
    ];
    const payload = new Uint8Array(encodeLengthDelimited(1, otpParam));
    const uri = `otpauth-migration://offline?data=${encodeURIComponent(
      bytesToBase64(payload),
    )}&version=1`;

    const lines = parseGoogleMigrationUri(uri);
    expect(lines).toHaveLength(1);

    const parsed = parseOtpAuthUri(lines[0] ?? "");
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.account.issuer).toBe("示例服务");
      expect(parsed.account.account).toBe("测试账号:1");
      expect(parsed.account.type).toBe("hotp");
      expect(parsed.account.counter).toBe(7);
      expect(parsed.account.digits).toBe(8);
      expect(parsed.account.algorithm).toBe("SHA256");
    }
  });

  it("handles stm-/blz- prefixes, preserves '+' in issuer, ignores empty &issuer=, and rejects unknown otpauth types", async () => {
    const steam = parseOtpAuthUri(
      "OTPAUTH://totp/Steam:player?secret=stm-JBSWY3DPEHPK3PXP&issuer=Steam",
    );
    expect(steam.ok).toBe(true);
    if (steam.ok) {
      expect(steam.account.type).toBe("steam");
      expect(steam.account.secret).toBe("JBSWY3DPEHPK3PXP");
    }

    const battle = parseOtpAuthUri(
      "otpauth://totp/Blizzard:hero?secret=blz-JBSWY3DPEHPK3PXP&issuer=Disney%2B",
    );
    expect(battle.ok).toBe(true);
    if (battle.ok) {
      expect(battle.account.type).toBe("battle");
      expect(battle.account.digits).toBe(8);
      expect(battle.account.issuer).toBe("Disney+");
    }

    const emptyIssuerParam = parseOtpAuthUri(
      "otpauth://totp/GitHub:alice?secret=JBSWY3DPEHPK3PXP&issuer=",
    );
    expect(emptyIssuerParam.ok).toBe(true);
    if (emptyIssuerParam.ok) {
      expect(emptyIssuerParam.account.issuer).toBe("GitHub");
    }

    expect(
      parseOtpAuthUri("otpauth://unknown/a?secret=JBSWY3DPEHPK3PXP"),
    ).toEqual({ ok: false, reason: "invalid_uri" });

    // Hex account with only A-F / 2-7 characters must export as Base32 so re-import yields identical OTPs
    const hexAccount: OtpAccount = {
      ...SAMPLE_ACCOUNT,
      type: "hex",
      secret: "abcdef2345672345",
    };
    const uri = formatOtpAuthUri(hexAccount);
    expect(uri).toBeTruthy();
    const reimported = parseOtpAuthUri(uri ?? "");
    expect(reimported.ok).toBe(true);
    if (reimported.ok) {
      const codeOrig = await generateOtpCode({
        type: hexAccount.type,
        secret: hexAccount.secret,
        nowMs: 1_700_000_000_000,
      });
      const codeReimported = await generateOtpCode({
        type: reimported.account.type,
        secret: reimported.account.secret,
        nowMs: 1_700_000_000_000,
      });
      expect(codeReimported).toBe(codeOrig);
    }
  });
});

describe("core/domain (strict domain boundary matching)", () => {
  it("extracts site context cleanly without DOM", () => {
    const ctx = extractSiteContext(
      "https://gist.github.com/login",
      "Sign in to GitHub",
    );
    expect(ctx.hostname).toBe("gist.github.com");
    expect(ctx.domainName).toBe("github");
    expect(ctx.title).toBe("signintogithub");
  });

  it("prevents phishing substring bypass on issuer::host rules", () => {
    expect(hostMatchesRule("github.com", "github.com")).toBe(true);
    expect(hostMatchesRule("gist.github.com", "github.com")).toBe(true);
    expect(hostMatchesRule("github.com.evil.com", "github.com")).toBe(false);
    expect(hostMatchesRule("fakegithub.com", "github.com")).toBe(false);

    const account: OtpAccount = {
      ...SAMPLE_ACCOUNT,
      issuer: "GitHub::github.com",
    };

    expect(
      matchAccountsForSite(
        extractSiteContext("https://github.com.evil.com", "GitHub"),
        [account],
      ),
    ).toHaveLength(0);

    expect(
      matchAccountsForSite(
        extractSiteContext("https://gist.github.com", "Gist"),
        [account],
      ),
    ).toHaveLength(1);
  });

  it("blocks title-spoofing phishing in strictHostOnly autofill mode", () => {
    const githubAccount: OtpAccount = {
      ...SAMPLE_ACCOUNT,
      issuer: "GitHub",
    };
    const phishingSite = extractSiteContext(
      "https://evil-login.example/auth",
      "Sign in to GitHub",
    );
    const legitSite = extractSiteContext(
      "https://github.com/sessions/two-factor",
      "Two-factor authentication",
    );

    expect(
      matchAccountsForSite(phishingSite, [githubAccount], {
        strictHostOnly: true,
      }),
    ).toHaveLength(0);
    expect(
      matchAccountsForSite(legitSite, [githubAccount], {
        strictHostOnly: true,
      }),
    ).toHaveLength(1);

    // Short 1-2 char issuers must not false-match unrelated titles
    const shortIssuerAccount: OtpAccount = { ...SAMPLE_ACCOUNT, issuer: "X" };
    expect(
      matchAccountsForSite(
        extractSiteContext("https://example.com", "Example Page"),
        [shortIssuerAccount],
      ),
    ).toHaveLength(0);
  });
});

describe("core/backup (v4 encrypted, legacy plain JSON, and otpauth lines)", () => {
  it("round-trips plain JSON backup compatible with Authenticator v8.0.1", async () => {
    const json = serializePlainJsonBackup([SAMPLE_ACCOUNT]);
    const parsed = await parseBackupInput(json);
    expect(parsed.kind).toBe("accounts");
    if (parsed.kind === "accounts") {
      expect(parsed.accounts).toHaveLength(1);
      expect(parsed.accounts[0]?.secret).toBe(SAMPLE_ACCOUNT.secret);
      expect(parsed.accounts[0]?.issuer).toBe("GitHub");
    }
  });

  it("round-trips v4 encrypted JSON backup with password verification", async () => {
    const { keyRecord, sessionKey } = await createVaultKey(
      "backup-pass",
      10_000,
    );
    const json = await serializeEncryptedJsonBackup(
      [SAMPLE_ACCOUNT],
      keyRecord,
      sessionKey,
    );

    const promptResult = await parseBackupInput(json);
    expect(promptResult.kind).toBe("needs_password");
    if (promptResult.kind !== "needs_password") return;

    const wrongResult = await decryptV4Backup(promptResult.payload, "bad-pass");
    expect(wrongResult).toEqual({ kind: "error", reason: "wrong_password" });

    const okResult = await decryptV4Backup(promptResult.payload, "backup-pass");
    expect(okResult.kind).toBe("accounts");
    if (okResult.kind === "accounts") {
      expect(okResult.accounts).toHaveLength(1);
      expect(okResult.accounts[0]?.secret).toBe(SAMPLE_ACCOUNT.secret);
    }
  });

  it("round-trips otpauth:// line exports without double encoding", async () => {
    const lines = serializeOtpAuthLinesBackup([SAMPLE_ACCOUNT]);
    const parsed = await parseBackupInput(lines);
    expect(parsed.kind).toBe("accounts");
    if (parsed.kind === "accounts") {
      expect(parsed.accounts[0]?.account).toBe("alice@example.com");
      expect(parsed.accounts[0]?.issuer).toBe("GitHub");
    }
  });

  it("explicitly reports unsupported legacy encrypted JSON backups", async () => {
    const legacyEnc = JSON.stringify({
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa": {
        dataType: "EncOTPStorage",
        keyId: "old-key",
        data: "U2FsdGVkX1...",
        index: 0,
      },
    });
    const parsed = await parseBackupInput(legacyEnc);
    expect(parsed).toEqual({
      kind: "error",
      reason: "unsupported_legacy_encrypted",
    });
  });

  it("rejects v4 encrypted backup with excessive PBKDF2 iterations", async () => {
    const { keyRecord, sessionKey } = await createVaultKey("pass", 10_000);
    const json = await serializeEncryptedJsonBackup(
      [SAMPLE_ACCOUNT],
      keyRecord,
      sessionKey,
    );
    const obj = JSON.parse(json);
    obj.key.iterations = MAX_PBKDF2_ITERATIONS + 100;

    const parsed = await parseBackupInput(JSON.stringify(obj), "pass");
    expect(parsed).toEqual({ kind: "error", reason: "invalid_format" });
  });
});
