import argon2 from "argon2-browser";

window.addEventListener("message", (event) => {
  const message = event.data;
  const source = event.source as Window;

  if (!source || !message || typeof message !== "object") {
    return;
  }

  switch (message.action) {
    case "ping":
      source.postMessage(
        { requestId: message.requestId, response: "pong" },
        event.origin
      );
      break;

    case "hash":
      Argon.hash(message.value, message.salt)
        .then((hash) => {
          source.postMessage(
            { requestId: message.requestId, response: hash },
            event.origin
          );
        })
        .catch((err) => {
          console.error("Error computing argon2 hash", err);
          source.postMessage(
            {
              requestId: message.requestId,
              error: err instanceof Error ? err.message : String(err),
            },
            event.origin
          );
        });
      break;

    case "verify":
      Argon.compareHash(message.hash, message.value)
        .then((result) => {
          source.postMessage(
            { requestId: message.requestId, response: result },
            event.origin
          );
        })
        .catch((err) => {
          console.error("Error verifying argon2 hash", err);
          source.postMessage(
            { requestId: message.requestId, response: false },
            event.origin
          );
        });
      break;

    default:
      break;
  }
  return;
});

class Argon {
  static async hash(value: string, salt: string | Uint8Array) {
    const hash = await argon2.hash({
      pass: value,
      salt: salt,
      time: 2,
      mem: 1024 * 19,
      parallelism: 1,
      hashLen: 32,
      type: argon2.ArgonType.Argon2id,
    });

    return hash.encoded;
  }

  static compareHash(hash: string, value: string) {
    return new Promise((resolve: (value: boolean) => void) => {
      argon2
        .verify({
          pass: value,
          encoded: hash,
        })
        .then(() => resolve(true))
        .catch((e: { message: string; code: number }) => {
          console.error("Error decoding hash", e);
          resolve(false);
        });
    });
  }
}
