import jsQR from "jsqr";
import { t } from "../platform/i18n";
import type { ContentNotifyKind, TabMessage } from "../platform/messages";

const OVERLAY_ID = "__tiny2fa_overlay__";
const BOX_ID = "__tiny2fa_box__";
const HINT_ID = "__tiny2fa_hint__";

interface WindowWithGuard extends Window {
  __tiny2faCaptureLoaded?: boolean;
}

export default defineUnlistedScript(() => {
  const win = window as WindowWithGuard;
  if (win.__tiny2faCaptureLoaded) {
    return;
  }
  win.__tiny2faCaptureLoaded = true;

  let startX = 0;
  let startY = 0;
  let isDragging = false;

  function hideOverlay(): void {
    isDragging = false;
    const overlay = document.getElementById(OVERLAY_ID);
    const box = document.getElementById(BOX_ID);
    if (box) {
      box.style.display = "none";
    }
    if (overlay) {
      overlay.style.display = "none";
    }
  }

  function ensureOverlay(): HTMLDivElement {
    let overlay = document.getElementById(OVERLAY_ID) as HTMLDivElement | null;
    if (overlay) {
      return overlay;
    }

    overlay = document.createElement("div");
    overlay.id = OVERLAY_ID;
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      background: "rgba(15, 23, 42, 0.35)",
      zIndex: "2147483647",
      cursor: "crosshair",
      userSelect: "none",
      display: "none",
    });

    const hint = document.createElement("div");
    hint.id = HINT_ID;
    hint.textContent = t(
      "capture_overlay_hint",
      "Drag across a QR code · Press Esc to cancel",
    );
    Object.assign(hint.style, {
      position: "fixed",
      top: "20px",
      left: "50%",
      transform: "translateX(-50%)",
      padding: "8px 16px",
      borderRadius: "999px",
      background: "rgba(15, 23, 42, 0.9)",
      color: "#f8fafc",
      fontSize: "13px",
      fontFamily: "system-ui, -apple-system, sans-serif",
      boxShadow: "0 8px 24px rgba(0, 0, 0, 0.3)",
      pointerEvents: "none",
    });
    overlay.appendChild(hint);

    const box = document.createElement("div");
    box.id = BOX_ID;
    Object.assign(box.style, {
      position: "fixed",
      border: "2px solid #38bdf8",
      background: "rgba(56, 189, 248, 0.14)",
      boxShadow: "0 0 0 1px rgba(15, 23, 42, 0.35)",
      display: "none",
      pointerEvents: "none",
    });
    overlay.appendChild(box);

    overlay.addEventListener("contextmenu", (e) => e.preventDefault());

    overlay.addEventListener("mousedown", (e) => {
      if (e.button !== 0) {
        return;
      }
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      box.style.left = `${startX}px`;
      box.style.top = `${startY}px`;
      box.style.width = "1px";
      box.style.height = "1px";
      box.style.display = "block";
    });

    overlay.addEventListener("mousemove", (e) => {
      if (!isDragging) {
        return;
      }
      const left = Math.min(startX, e.clientX);
      const top = Math.min(startY, e.clientY);
      const width = Math.max(0, Math.abs(startX - e.clientX) - 1);
      const height = Math.max(0, Math.abs(startY - e.clientY) - 1);
      box.style.left = `${left}px`;
      box.style.top = `${top}px`;
      box.style.width = `${width}px`;
      box.style.height = `${height}px`;
    });

    overlay.addEventListener("mouseup", (e) => {
      if (!isDragging || e.button !== 0) {
        return;
      }
      isDragging = false;
      const left = Math.min(startX, e.clientX) + 1;
      const top = Math.min(startY, e.clientY) + 1;
      const width = Math.abs(startX - e.clientX) - 1;
      const height = Math.abs(startY - e.clientY) - 1;

      hideOverlay();

      if (width < 8 || height < 8) {
        return;
      }

      window.setTimeout(() => {
        chrome.runtime.sendMessage({
          action: "getCapture",
          info: { left, top, width, height },
        });
      }, 120);
    });

    document.body.appendChild(overlay);
    return overlay;
  }

  function decodeCapturedRegion(
    url: string,
    left: number,
    top: number,
    width: number,
    height: number,
  ): void {
    const img = new Image();
    img.onload = () => {
      const ratio = img.width / window.innerWidth;
      const sx = Math.max(0, Math.floor(left * ratio));
      const sy = Math.max(0, Math.floor(top * ratio));
      const sw = Math.min(img.width - sx, Math.ceil(width * ratio));
      const sh = Math.min(img.height - sy, Math.ceil(height * ratio));

      if (sw <= 0 || sh <= 0) {
        alert(t("errorqr", "Unrecognized QR code."));
        return;
      }

      const canvas = document.createElement("canvas");
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        alert(t("errorqr", "Unrecognized QR code."));
        return;
      }

      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      const imageData = ctx.getImageData(0, 0, sw, sh);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height);

      if (!decoded?.data) {
        alert(t("errorqr", "Unrecognized QR code."));
        return;
      }

      chrome.runtime.sendMessage({
        action: "getTotp",
        text: decoded.data,
      });
    };
    img.onerror = () => {
      alert(t("errorqr", "Unrecognized QR code."));
    };
    img.src = url;
  }

  function setInputValue(input: HTMLInputElement, value: string): void {
    const nativeSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )?.set;
    if (nativeSetter) {
      nativeSetter.call(input, value);
    } else {
      input.value = value;
    }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function isEditableVisible(input: HTMLInputElement): boolean {
    if (input.disabled || input.readOnly) {
      return false;
    }
    const style = window.getComputedStyle(input);
    return style.display !== "none" && style.visibility !== "hidden";
  }

  function pasteCode(code: string): void {
    const allowedTypes = new Set(["text", "number", "tel", "password"]);
    const inputs = Array.from(document.querySelectorAll("input")).filter(
      (el): el is HTMLInputElement =>
        allowedTypes.has(el.type) && isEditableVisible(el),
    );
    if (inputs.length === 0) {
      return;
    }

    const canOverwrite = (el: HTMLInputElement) =>
      !el.value || /^(\d{6}|\d{8}|[2-9BCDFGHJKMNPQRTVWXY]{5})$/.test(el.value);

    const keywords = [
      "2fa",
      "otp",
      "authenticator",
      "factor",
      "code",
      "totp",
      "twofactorcode",
    ];

    for (const input of inputs) {
      const nameLower = input.name.toLowerCase();
      const idLower = input.id.toLowerCase();
      const acLower = (input.autocomplete || "").toLowerCase();
      if (
        acLower === "one-time-code" ||
        keywords.some((kw) => nameLower.includes(kw) || idLower.includes(kw))
      ) {
        if (canOverwrite(input)) {
          setInputValue(input, code);
        }
        return;
      }
    }

    const active = document.activeElement;
    if (active instanceof HTMLInputElement && isEditableVisible(active)) {
      if (canOverwrite(active)) {
        setInputValue(active, code);
      }
      return;
    }

    for (const input of inputs) {
      if (input.type !== "password" && canOverwrite(input)) {
        setInputValue(input, code);
        return;
      }
    }
  }

  function showNotification(kind: ContentNotifyKind, detail?: string): void {
    switch (kind) {
      case "added":
        alert(`${detail ?? ""}${t("added", " has been added.")}`);
        break;
      case "errorqr":
        alert(t("errorqr", "Unrecognized QR code."));
        break;
      case "errorsecret":
        alert(
          `${t("errorsecret", "Invalid account secret")}${detail ? `: ${detail}` : ""}`,
        );
        break;
      case "errorenc":
        alert(
          t(
            "phrase_incorrect",
            "Vault is locked. Please unlock Tiny2FA first.",
          ),
        );
        break;
      case "migrationfail":
        alert(t("migration_fail", "Import failed."));
        break;
      case "migrationpartlyfail":
        alert(t("migration_partly_fail", "Some accounts failed to import."));
        break;
      case "migrationsuccess":
        alert(t("updateSuccess", "Success."));
        break;
      case "text":
        if (detail) {
          alert(detail);
        }
        break;
    }
  }

  window.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key !== "Escape") {
      return;
    }
    const overlay = document.getElementById(OVERLAY_ID);
    if (overlay && overlay.style.display !== "none") {
      event.preventDefault();
      hideOverlay();
    }
  });

  chrome.runtime.onMessage.addListener(
    (message: TabMessage, _sender, sendResponse) => {
      switch (message.action) {
        case "capture": {
          const overlay = ensureOverlay();
          overlay.style.display = "block";
          sendResponse("beginCapture");
          break;
        }
        case "sendCaptureUrl":
          decodeCapturedRegion(
            message.info.url,
            message.info.left,
            message.info.top,
            message.info.width,
            message.info.height,
          );
          break;
        case "stopCapture":
          hideOverlay();
          break;
        case "pastecode":
          pasteCode(message.code);
          break;
        case "notify":
          showNotification(message.kind, message.detail);
          break;
      }
      return false;
    },
  );
});
