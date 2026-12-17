import { expect } from "chai";
import * as CryptoJS from "crypto-js";
import { parseOtpAuthUri } from "../models/otpauth";
import { KeyUtilities } from "../models/key-utilities";
import { OTPEntry, OTPType, OTPAlgorithm, DataType } from "../models/otp";
import { Encryption } from "../models/encryption";
import { EntryStorage } from "../models/storage";
import { getOTPAuthPerLineFromOPTAuthMigration } from "../models/migration";
import { getMatchedEntries } from "../utils";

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

function toBase64(bytes: number[]): string {
  const words: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    words[i >>> 2] |= bytes[i] << (24 - (i % 4) * 8);
  }
  const wordArray = CryptoJS.lib.WordArray.create(words, bytes.length);
  return CryptoJS.enc.Base64.stringify(wordArray);
}

describe("Core security and parsing fixes", () => {
  describe("parseOtpAuthUri", () => {
    it("parses standard TOTP URI and preserves colons in account name", () => {
      const res = parseOtpAuthUri(
        "otpauth://totp/GitHub:alice:work@example.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub&period=45&digits=8&algorithm=SHA256"
      );
      expect(res.ok).to.equal(true);
      if (res.ok) {
        expect(res.entry.type).to.equal("totp");
        expect(res.entry.issuer).to.equal("GitHub");
        expect(res.entry.account).to.equal("alice:work@example.com");
        expect(res.entry.secret).to.equal("JBSWY3DPEHPK3PXP");
        expect(res.entry.period).to.equal(45);
        expect(res.entry.digits).to.equal(8);
        expect(res.entry.algorithm).to.equal("SHA256");
      }
    });

    it("preserves HOTP counter parameter", () => {
      const res = parseOtpAuthUri(
        "otpauth://hotp/Example:bob?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&counter=42"
      );
      expect(res.ok).to.equal(true);
      if (res.ok) {
        expect(res.entry.type).to.equal("hotp");
        expect(res.entry.counter).to.equal(42);
      }
    });

    it("rejects malformed URIs and invalid secrets cleanly", () => {
      expect(parseOtpAuthUri("otpauth:broken").ok).to.equal(false);
      const invalidSecret = parseOtpAuthUri(
        "otpauth://totp/Test?secret=NOT_VALID_SECRET!"
      );
      expect(invalidSecret.ok).to.equal(false);
      if (!invalidSecret.ok) {
        expect(invalidSecret.reason).to.equal("invalid_secret");
      }
    });
  });

  describe("KeyUtilities", () => {
    it("matches RFC 4226 HOTP test vectors", () => {
      const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
      expect(
        KeyUtilities.generate(OTPType.hotp, secret, 0, 30, 6, OTPAlgorithm.SHA1)
      ).to.equal("755224");
      expect(
        KeyUtilities.generate(OTPType.hotp, secret, 1, 30, 6, OTPAlgorithm.SHA1)
      ).to.equal("287082");
    });

    it("throws on invalid Base32 characters", () => {
      expect(() =>
        KeyUtilities.generate(
          OTPType.totp,
          "INVALID0189SECRET",
          0,
          30,
          6,
          OTPAlgorithm.SHA1
        )
      ).to.throw("Invalid Base32 string");
    });
  });

  describe("Google Authenticator migration parser", () => {
    it("decodes UTF-8 fields, HOTP counter, and extra query parameters", () => {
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
      const payload = encodeLengthDelimited(1, otpParam);
      const uri = `otpauth-migration://offline?data=${encodeURIComponent(
        toBase64(payload)
      )}&version=1`;

      const lines = getOTPAuthPerLineFromOPTAuthMigration(uri);
      expect(lines.length).to.equal(1);

      const parsed = parseOtpAuthUri(lines[0]);
      expect(parsed.ok).to.equal(true);
      if (parsed.ok) {
        expect(parsed.entry.type).to.equal("hotp");
        expect(parsed.entry.issuer).to.equal("示例服务");
        expect(parsed.entry.account).to.equal("测试账号:1");
        expect(parsed.entry.algorithm).to.equal("SHA256");
        expect(parsed.entry.digits).to.equal(8);
        expect(parsed.entry.counter).to.equal(7);
      }
    });
  });

  describe("Domain matching security", () => {
    it("enforces strict domain boundary for issuer::host rules", () => {
      const entry = new OTPEntry({
        type: OTPType.totp,
        index: 0,
        issuer: "GitHub::github.com",
        account: "alice",
        encrypted: false,
        secret: "JBSWY3DPEHPK3PXP",
      });

      const exact = getMatchedEntries(
        ["signintogithub", "github", "github.com"],
        [entry]
      );
      expect(exact && exact.length).to.equal(1);

      const subdomain = getMatchedEntries(
        ["gist", "github", "gist.github.com"],
        [entry]
      );
      expect(subdomain && subdomain.length).to.equal(1);

      const phishing = getMatchedEntries(
        ["github", "evil", "github.com.evil.com"],
        [entry]
      );
      expect(phishing && phishing.length).to.equal(0);

      const lookalike = getMatchedEntries(
        ["github", "fakegithub", "fakegithub.com"],
        [entry]
      );
      expect(lookalike && lookalike.length).to.equal(0);
    });
  });

  describe("Encryption fail-closed behavior", () => {
    it("throws instead of exporting plaintext when keyId is missing", () => {
      const brokenEncryption = new Encryption("some-secret-hash", "");
      const entry = new OTPEntry(
        {
          type: OTPType.totp,
          index: 0,
          issuer: "Example",
          account: "alice",
          encrypted: false,
          secret: "JBSWY3DPEHPK3PXP",
        },
        brokenEncryption
      );

      expect(() => EntryStorage.getExport([entry], true)).to.throw(
        "Could not encrypt malformed entry"
      );
    });

    it("encrypts and decrypts EncOTPStorage round-trip with valid keyId", () => {
      const validEncryption = new Encryption("strong-hash-key", "key-uuid-1");
      const entry = new OTPEntry(
        {
          type: OTPType.totp,
          index: 0,
          issuer: "Example",
          account: "alice",
          encrypted: false,
          secret: "JBSWY3DPEHPK3PXP",
        },
        validEncryption
      );

      const exported = EntryStorage.getExport([entry], true);
      const encItem = exported[entry.hash];
      expect(encItem.dataType).to.equal(DataType.EncOTPStorage);
      if (encItem.dataType === DataType.EncOTPStorage) {
        const restored = new OTPEntry({
          encrypted: true,
          keyId: encItem.keyId,
          encData: encItem.data,
          hash: entry.hash,
          index: 0,
        });
        restored.applyEncryption(validEncryption);
        expect(restored.secret).to.equal("JBSWY3DPEHPK3PXP");
        expect(restored.issuer).to.equal("Example");
        expect(restored.account).to.equal("alice");
      }
    });
  });
});
