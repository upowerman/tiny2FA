import { BrowserStorage, isOldKey } from "./storage";

let sandboxReadyPromise: Promise<void> | null = null;

function waitForSandboxReady(iframe: HTMLIFrameElement): Promise<void> {
  if (sandboxReadyPromise) {
    return sandboxReadyPromise;
  }

  sandboxReadyPromise = new Promise<void>((resolve, reject) => {
    const contentWindow = iframe.contentWindow;
    if (!contentWindow) {
      sandboxReadyPromise = null;
      reject(new Error("argon-sandbox contentWindow missing!"));
      return;
    }

    const requestId = crypto.randomUUID();
    let settled = false;

    const onPong = (response: MessageEvent) => {
      if (
        response.source !== contentWindow ||
        !response.data ||
        response.data.requestId !== requestId
      ) {
        return;
      }
      if (!settled) {
        settled = true;
        cleanup();
        resolve();
      }
    };

    window.addEventListener("message", onPong);
    const sendPing = () => {
      try {
        contentWindow.postMessage({ action: "ping", requestId }, "*");
      } catch {
        // Ignore transient postMessage failures while iframe is initializing
      }
    };

    sendPing();
    const pollTimer = window.setInterval(sendPing, 50);
    const timeoutTimer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        sandboxReadyPromise = null;
        reject(new Error("argon-sandbox initialization timed out"));
      }
    }, 10000);

    function cleanup() {
      window.removeEventListener("message", onPong);
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
    }
  });

  return sandboxReadyPromise;
}

async function postArgonMessage<T>(
  payload: Record<string, unknown>
): Promise<T> {
  const iframe = document.getElementById("argon-sandbox");
  if (!(iframe instanceof HTMLIFrameElement) || !iframe.contentWindow) {
    throw new Error("argon-sandbox missing!");
  }

  await waitForSandboxReady(iframe);

  const contentWindow = iframe.contentWindow;
  const requestId = crypto.randomUUID();

  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener("message", onMessage);
      reject(new Error("argon2 operation timed out"));
    }, 30000);

    const onMessage = (response: MessageEvent) => {
      if (
        response.source !== contentWindow ||
        !response.data ||
        response.data.requestId !== requestId
      ) {
        return;
      }
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      if (response.data.error) {
        reject(new Error(String(response.data.error)));
        return;
      }
      resolve(response.data.response as T);
    };

    window.addEventListener("message", onMessage);
    contentWindow.postMessage({ ...payload, requestId }, "*");
  });
}

export async function argonHash(
  value: string,
  salt: string
): Promise<string | undefined> {
  return postArgonMessage<string | undefined>({
    action: "hash",
    value,
    salt,
  });
}

export async function argonVerify(
  value: string,
  hash: string
): Promise<boolean> {
  return postArgonMessage<boolean>({
    action: "verify",
    value,
    hash,
  });
}

// Verify a password using keys in BrowserStorage
export async function verifyPasswordUsingKeyID(
  keyId: string,
  password: string
): Promise<boolean> {
  // Get key for current encryption
  const keys = await BrowserStorage.getKeys();
  if (isOldKey(keys)) {
    throw new Error(
      "v3 encryption not being used with verifyPassword. This should never happen!"
    );
  }

  const key = keys.find((key) => key.id === keyId);
  if (!key) {
    throw new Error(`Key ${keyId} not in BrowserStorage`);
  }

  return verifyPasswordUsingKey(key, password);
}

export async function verifyPasswordUsingKey(
  key: Key,
  password: string
): Promise<boolean> {
  // Hash password with argon
  const rawHash = await argonHash(password, key.salt);
  if (!rawHash) {
    throw new Error("argon2 did not return a hash!");
  }
  // https://passlib.readthedocs.io/en/stable/lib/passlib.hash.argon2.html#format-algorithm
  const possibleHash = rawHash.split("$")[5];

  // verify user password by comparing their password hash with the
  // hash of their password's hash
  return await argonVerify(possibleHash, key.hash);
}
