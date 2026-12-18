import type {
  EncryptedAccountRecord,
  OtpAccount,
  VaultKeyRecord,
  VaultSessionKey,
} from "./types";

export const MIN_PBKDF2_ITERATIONS = 10_000;
export const MAX_PBKDF2_ITERATIONS = 2_000_000;
export const PBKDF2_ITERATIONS = 600_000;
const VERIFIER_PLAINTEXT = "tiny2fa:v4:vault-verifier";

export function isValidPbkdf2Iterations(
  iterations: unknown,
): iterations is number {
  return (
    typeof iterations === "number" &&
    Number.isInteger(iterations) &&
    iterations >= MIN_PBKDF2_ITERATIONS &&
    iterations <= MAX_PBKDF2_ITERATIONS
  );
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const normalized = base64.trim().replace(/ /g, "+");
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importRawAesKey(rawKeyBase64: string): Promise<CryptoKey> {
  const raw = base64ToBytes(rawKeyBase64);
  if (raw.byteLength !== 32) {
    throw new Error("Invalid AES-256 key length");
  }
  return crypto.subtle.importKey(
    "raw",
    raw as BufferSource,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function deriveVaultSessionKey(
  password: string,
  saltBase64: string,
  keyId: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<VaultSessionKey> {
  if (!password) {
    throw new Error("Password cannot be empty");
  }
  if (!isValidPbkdf2Iterations(iterations)) {
    throw new Error(
      `Invalid PBKDF2 iterations: must be an integer between ${MIN_PBKDF2_ITERATIONS} and ${MAX_PBKDF2_ITERATIONS}`,
    );
  }
  const salt = base64ToBytes(saltBase64);
  const passwordKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password) as BufferSource,
    "PBKDF2",
    false,
    ["deriveBits"],
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    passwordKey,
    256,
  );

  return {
    keyId,
    rawKeyBase64: bytesToBase64(new Uint8Array(derivedBits)),
  };
}

export async function encryptPayload(
  plaintext: string,
  sessionKey: VaultSessionKey,
): Promise<{ iv: string; ciphertext: string }> {
  const aesKey = await importRawAesKey(sessionKey.rawKeyBase64);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    aesKey,
    new TextEncoder().encode(plaintext) as BufferSource,
  );
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptPayload(
  ivBase64: string,
  ciphertextBase64: string,
  sessionKey: VaultSessionKey,
): Promise<string | null> {
  try {
    const aesKey = await importRawAesKey(sessionKey.rawKeyBase64);
    const iv = base64ToBytes(ivBase64);
    const ciphertext = base64ToBytes(ciphertextBase64);
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      aesKey,
      ciphertext as BufferSource,
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    return null;
  }
}

export async function createVaultKey(
  password: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<{ keyRecord: VaultKeyRecord; sessionKey: VaultSessionKey }> {
  const id = crypto.randomUUID();
  const salt = bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
  const sessionKey = await deriveVaultSessionKey(
    password,
    salt,
    id,
    iterations,
  );
  const verifier = await encryptPayload(VERIFIER_PLAINTEXT, sessionKey);

  return {
    keyRecord: {
      dataType: "Key",
      version: 4,
      id,
      kdf: "PBKDF2-SHA256",
      iterations,
      salt,
      verifierIv: verifier.iv,
      verifierCiphertext: verifier.ciphertext,
    },
    sessionKey,
  };
}

export async function unlockVaultWithPassword(
  password: string,
  keyRecord: VaultKeyRecord,
): Promise<VaultSessionKey | null> {
  if (!password || !isValidPbkdf2Iterations(keyRecord.iterations)) {
    return null;
  }
  const candidate = await deriveVaultSessionKey(
    password,
    keyRecord.salt,
    keyRecord.id,
    keyRecord.iterations,
  );
  const verified = await decryptPayload(
    keyRecord.verifierIv,
    keyRecord.verifierCiphertext,
    candidate,
  );
  if (verified !== VERIFIER_PLAINTEXT) {
    return null;
  }
  return candidate;
}

export async function encryptAccount(
  account: OtpAccount,
  sessionKey: VaultSessionKey,
): Promise<EncryptedAccountRecord> {
  if (!sessionKey.keyId || !sessionKey.rawKeyBase64) {
    throw new Error("Cannot encrypt account without a valid session key");
  }
  const encrypted = await encryptPayload(JSON.stringify(account), sessionKey);
  return {
    dataType: "EncOTPStorage",
    version: 4,
    keyId: sessionKey.keyId,
    iv: encrypted.iv,
    ciphertext: encrypted.ciphertext,
    index: account.index,
  };
}

export async function decryptAccount(
  record: EncryptedAccountRecord,
  sessionKey: VaultSessionKey,
): Promise<OtpAccount | null> {
  const text = await decryptPayload(record.iv, record.ciphertext, sessionKey);
  if (!text) {
    return null;
  }
  try {
    const parsed = JSON.parse(text) as Partial<OtpAccount>;
    if (!parsed || typeof parsed !== "object" || !parsed.secret) {
      return null;
    }
    return {
      id:
        typeof parsed.id === "string" && parsed.id
          ? parsed.id
          : crypto.randomUUID(),
      type: parsed.type ?? "totp",
      issuer: parsed.issuer ?? "",
      account: parsed.account ?? "",
      secret: parsed.secret,
      algorithm: parsed.algorithm ?? "SHA1",
      digits: parsed.digits ?? 6,
      period: parsed.period ?? 30,
      counter: parsed.counter ?? 0,
      pinned: Boolean(parsed.pinned),
      index:
        typeof record.index === "number" ? record.index : (parsed.index ?? 0),
    };
  } catch {
    return null;
  }
}
