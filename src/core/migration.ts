import { base64ToBytes } from "./crypto";
import { encodeBase32 } from "./otp";

function readVarint(
  data: Uint8Array,
  offset: number,
): { value: number; nextOffset: number } | null {
  let result = 0;
  let multiplier = 1;
  let pos = offset;
  while (pos < data.length) {
    const byte = data[pos++];
    if (byte === undefined) {
      return null;
    }
    result += (byte & 0x7f) * multiplier;
    if ((byte & 0x80) === 0) {
      return { value: result, nextOffset: pos };
    }
    multiplier *= 128;
    if (pos - offset > 10) {
      return null;
    }
  }
  return null;
}

function skipField(
  data: Uint8Array,
  offset: number,
  wireType: number,
): number | null {
  switch (wireType) {
    case 0: {
      const v = readVarint(data, offset);
      return v ? v.nextOffset : null;
    }
    case 1:
      return offset + 8 <= data.length ? offset + 8 : null;
    case 2: {
      const len = readVarint(data, offset);
      if (!len || len.nextOffset + len.value > data.length) {
        return null;
      }
      return len.nextOffset + len.value;
    }
    case 5:
      return offset + 4 <= data.length ? offset + 4 : null;
    default:
      return null;
  }
}

function parseOtpParameters(buf: Uint8Array): string | null {
  const decoder = new TextDecoder("utf-8");
  let offset = 0;
  let secretBytes: Uint8Array | null = null;
  let account = "";
  let issuer = "";
  let algorithm = "SHA1";
  let digits = 6;
  let type = "totp";
  let counter = 0;

  while (offset < buf.length) {
    const tag = readVarint(buf, offset);
    if (!tag) {
      break;
    }
    offset = tag.nextOffset;
    const fieldNumber = tag.value >>> 3;
    const wireType = tag.value & 0x07;

    if (fieldNumber === 1 && wireType === 2) {
      const len = readVarint(buf, offset);
      if (!len || len.nextOffset + len.value > buf.length) {
        return null;
      }
      secretBytes = buf.subarray(len.nextOffset, len.nextOffset + len.value);
      offset = len.nextOffset + len.value;
    } else if (fieldNumber === 2 && wireType === 2) {
      const len = readVarint(buf, offset);
      if (!len || len.nextOffset + len.value > buf.length) {
        return null;
      }
      account = decoder.decode(
        buf.subarray(len.nextOffset, len.nextOffset + len.value),
      );
      offset = len.nextOffset + len.value;
    } else if (fieldNumber === 3 && wireType === 2) {
      const len = readVarint(buf, offset);
      if (!len || len.nextOffset + len.value > buf.length) {
        return null;
      }
      issuer = decoder.decode(
        buf.subarray(len.nextOffset, len.nextOffset + len.value),
      );
      offset = len.nextOffset + len.value;
    } else if (fieldNumber === 4 && wireType === 0) {
      const val = readVarint(buf, offset);
      if (!val) {
        return null;
      }
      algorithm = ["SHA1", "SHA1", "SHA256", "SHA512"][val.value] ?? "SHA1";
      offset = val.nextOffset;
    } else if (fieldNumber === 5 && wireType === 0) {
      const val = readVarint(buf, offset);
      if (!val) {
        return null;
      }
      digits = [6, 6, 8][val.value] ?? 6;
      offset = val.nextOffset;
    } else if (fieldNumber === 6 && wireType === 0) {
      const val = readVarint(buf, offset);
      if (!val) {
        return null;
      }
      type = ["totp", "hotp", "totp"][val.value] ?? "totp";
      offset = val.nextOffset;
    } else if (fieldNumber === 7 && wireType === 0) {
      const val = readVarint(buf, offset);
      if (!val) {
        return null;
      }
      counter = val.value;
      offset = val.nextOffset;
    } else {
      const skipped = skipField(buf, offset, wireType);
      if (skipped === null) {
        break;
      }
      offset = skipped;
    }
  }

  if (!secretBytes || secretBytes.length === 0) {
    return null;
  }

  const secret = encodeBase32(secretBytes);
  const encodedAccount = encodeURIComponent(account);
  const encodedIssuer = encodeURIComponent(issuer);

  let label = encodedAccount;
  if (issuer && !account.startsWith(`${issuer}:`)) {
    label = `${encodedIssuer}:${encodedAccount}`;
  } else if (!issuer && account.includes(":")) {
    label = `:${encodedAccount}`;
  }

  let line = `otpauth://${type}/${label}?secret=${secret}`;
  if (issuer) {
    line += `&issuer=${encodedIssuer}`;
  }
  line += `&algorithm=${algorithm}&digits=${digits}`;
  if (type === "hotp") {
    line += `&counter=${counter}`;
  }
  return line;
}

export function parseGoogleMigrationUri(migrationUri: string): string[] {
  const trimmed = migrationUri.trim();
  if (!/^otpauth-migration:/i.test(trimmed)) {
    return [];
  }

  const queryIdx = trimmed.indexOf("?");
  if (queryIdx === -1) {
    return [];
  }

  const params = new URLSearchParams(trimmed.slice(queryIdx + 1));
  const base64Data = params.get("data");
  if (!base64Data) {
    return [];
  }

  let byteData: Uint8Array;
  try {
    byteData = base64ToBytes(base64Data);
  } catch {
    return [];
  }

  const lines: string[] = [];
  let offset = 0;

  while (offset < byteData.length) {
    const tag = readVarint(byteData, offset);
    if (!tag) {
      break;
    }
    offset = tag.nextOffset;
    const fieldNumber = tag.value >>> 3;
    const wireType = tag.value & 0x07;

    if (fieldNumber === 1 && wireType === 2) {
      const len = readVarint(byteData, offset);
      if (!len || len.nextOffset + len.value > byteData.length) {
        break;
      }
      const entryBuf = byteData.subarray(
        len.nextOffset,
        len.nextOffset + len.value,
      );
      const parsed = parseOtpParameters(entryBuf);
      if (parsed) {
        lines.push(parsed);
      }
      offset = len.nextOffset + len.value;
    } else {
      const skipped = skipField(byteData, offset, wireType);
      if (skipped === null) {
        break;
      }
      offset = skipped;
    }
  }

  return lines;
}
