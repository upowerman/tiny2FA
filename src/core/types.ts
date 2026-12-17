export type OtpType = "totp" | "hotp" | "hex" | "hhex" | "battle" | "steam";

export type OtpAlgorithm = "SHA1" | "SHA256" | "SHA512";

export type ThemeMode = "system" | "light" | "dark" | "compact";

export type StorageLocation = "sync" | "local";

export interface OtpAccount {
  id: string;
  type: OtpType;
  issuer: string;
  account: string;
  secret: string;
  algorithm: OtpAlgorithm;
  digits: number;
  period: number;
  counter: number;
  pinned: boolean;
  index: number;
}

export interface PlainAccountRecord {
  dataType: "OTPStorage";
  hash: string;
  type: OtpType;
  issuer?: string;
  account?: string;
  secret: string;
  algorithm?: OtpAlgorithm;
  digits?: number;
  period?: number;
  counter?: number;
  pinned?: boolean;
  index: number;
  encrypted: false;
}

export interface EncryptedAccountRecord {
  dataType: "EncOTPStorage";
  version: 4;
  keyId: string;
  iv: string;
  ciphertext: string;
  index: number;
}

export interface VaultKeyRecord {
  dataType: "Key";
  version: 4;
  id: string;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  verifierIv: string;
  verifierCiphertext: string;
}

export type StoredAccountRecord = PlainAccountRecord | EncryptedAccountRecord;

export interface VaultSessionKey {
  keyId: string;
  rawKeyBase64: string;
}

export interface UserSettings {
  theme: ThemeMode;
  autofill: boolean;
  smartFilter: boolean;
  enableContextMenu: boolean;
  autolock: number;
  storageLocation: StorageLocation;
  offset: number;
  lastBackupReminderDay?: number;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  theme: "system",
  autofill: false,
  smartFilter: true,
  enableContextMenu: false,
  autolock: 30,
  storageLocation: "sync",
  offset: 0,
};

export interface ManagedPolicy {
  disableInstallHelp?: boolean;
  disableExport?: boolean;
  storageArea?: StorageLocation;
  feedbackURL?: string;
  enforcePassword?: boolean;
  enforceAutolock?: number;
  passwordPolicy?: string;
  passwordPolicyHint?: string;
}

export interface SiteContext {
  title: string | null;
  domainName: string | null;
  hostname: string | null;
}

export interface EncryptedBackupPayload {
  format: "tiny2fa-v4-encrypted";
  version: 4;
  exportedAt: string;
  key: VaultKeyRecord;
  entries: Record<string, EncryptedAccountRecord>;
}
