import * as CryptoJS from "crypto-js";

function byteArray2Base32(bytes: number[]) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const len = bytes.length;
  let result = "";
  let high = 0,
    low = 0,
    sh = 0,
    hasDataInLow = false;
  for (let i = 0; i < len; i += 5) {
    hasDataInLow = true;
    high = 0xf8 & bytes[i];
    result += chars.charAt(high >> 3);
    low = 0x07 & bytes[i];
    sh = 2;

    if (i + 1 < len) {
      high = 0xc0 & bytes[i + 1];
      result += chars.charAt((low << 2) + (high >> 6));
      result += chars.charAt((0x3e & bytes[i + 1]) >> 1);
      low = bytes[i + 1] & 0x01;
      sh = 4;
    }

    if (i + 2 < len) {
      high = 0xf0 & bytes[i + 2];
      result += chars.charAt((low << 4) + (high >> 4));
      low = 0x0f & bytes[i + 2];
      sh = 1;
    }

    if (i + 3 < len) {
      high = 0x80 & bytes[i + 3];
      result += chars.charAt((low << 1) + (high >> 7));
      result += chars.charAt((0x7c & bytes[i + 3]) >> 2);
      low = 0x03 & bytes[i + 3];
      sh = 3;
    }

    if (i + 4 < len) {
      hasDataInLow = false;
      high = 0xe0 & bytes[i + 4];
      result += chars.charAt((low << 3) + (high >> 5));
      result += chars.charAt(0x1f & bytes[i + 4]);
      low = 0;
      sh = 0;
    }
  }

  if (hasDataInLow) {
    result += chars.charAt(low << sh);
  }

  const padlen = 8 - (result.length % 8);
  return result + (padlen < 8 ? Array(padlen + 1).join("=") : "");
}

function wordArrayToByteArray(wordArray: CryptoJS.lib.WordArray) {
  const byteArray: number[] = [];
  for (let i = 0; i < wordArray.words.length; ++i) {
    const word = wordArray.words[i];
    for (let j = 3; j >= 0; --j) {
      byteArray.push((word >> (8 * j)) & 0xff);
    }
  }
  byteArray.length = wordArray.sigBytes;
  return byteArray;
}

function decodeUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== "undefined") {
    return new TextDecoder("utf-8").decode(bytes);
  }
  let result = "";
  for (let i = 0; i < bytes.length; i++) {
    result += String.fromCharCode(bytes[i]);
  }
  return result;
}

function readVarint(
  data: Uint8Array,
  offset: number
): { value: number; nextOffset: number } | null {
  let result = 0;
  let multiplier = 1;
  let pos = offset;
  while (pos < data.length) {
    const byte = data[pos++];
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
  wireType: number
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
      account = decodeUtf8(
        buf.subarray(len.nextOffset, len.nextOffset + len.value)
      );
      offset = len.nextOffset + len.value;
    } else if (fieldNumber === 3 && wireType === 2) {
      const len = readVarint(buf, offset);
      if (!len || len.nextOffset + len.value > buf.length) {
        return null;
      }
      issuer = decodeUtf8(
        buf.subarray(len.nextOffset, len.nextOffset + len.value)
      );
      offset = len.nextOffset + len.value;
    } else if (fieldNumber === 4 && wireType === 0) {
      const val = readVarint(buf, offset);
      if (!val) {
        return null;
      }
      algorithm =
        ["SHA1", "SHA1", "SHA256", "SHA512", "MD5"][val.value] || "SHA1";
      offset = val.nextOffset;
    } else if (fieldNumber === 5 && wireType === 0) {
      const val = readVarint(buf, offset);
      if (!val) {
        return null;
      }
      digits = [6, 6, 8][val.value] || 6;
      offset = val.nextOffset;
    } else if (fieldNumber === 6 && wireType === 0) {
      const val = readVarint(buf, offset);
      if (!val) {
        return null;
      }
      type = ["totp", "hotp", "totp"][val.value] || "totp";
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

  const secret = byteArray2Base32(Array.from(secretBytes));
  const encodedAccount = encodeURIComponent(account);
  const encodedIssuer = encodeURIComponent(issuer);
  let label = encodedAccount;
  if (issuer && !account.startsWith(`${issuer}:`)) {
    label = `${encodedIssuer}:${encodedAccount}`;
  } else if (!issuer && account.includes(":")) {
    label = `:${encodedAccount}`;
  }
  let line = `otpauth://${type}/${label}?secret=${secret}&issuer=${encodedIssuer}&algorithm=${algorithm}&digits=${digits}`;
  if (type === "hotp") {
    line += `&counter=${counter}`;
  }
  return line;
}

export function getOTPAuthPerLineFromOPTAuthMigration(migrationUri: string) {
  if (!migrationUri.startsWith("otpauth-migration:")) {
    return [];
  }

  const queryIdx = migrationUri.indexOf("?");
  if (queryIdx === -1) {
    return [];
  }

  const params = new URLSearchParams(migrationUri.slice(queryIdx + 1));
  const base64Data = params.get("data");
  if (!base64Data) {
    return [];
  }

  const normalizedBase64 = base64Data.replace(/ /g, "+");
  const wordArrayData = CryptoJS.enc.Base64.parse(normalizedBase64);
  const byteData = new Uint8Array(wordArrayToByteArray(wordArrayData));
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
        len.nextOffset + len.value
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
