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

  function applyImportantStyles(
    el: HTMLElement,
    styles: Record<string, string>,
  ): void {
    for (const [prop, value] of Object.entries(styles)) {
      el.style.setProperty(prop, value, "important");
    }
  }

  function getActiveModalDialog(): HTMLDialogElement | null {
    try {
      const modals = document.querySelectorAll("dialog:modal");
      return modals.length > 0
        ? (modals[modals.length - 1] as HTMLDialogElement)
        : null;
    } catch {
      return null;
    }
  }

  function getOverlayDefaultHost(): HTMLElement | null {
    return document.documentElement ?? document.body;
  }

  function showTopLayerPopover(el: HTMLElement): void {
    if (typeof el.showPopover !== "function") {
      return;
    }
    try {
      if (!el.matches(":popover-open")) {
        el.showPopover();
      }
    } catch {
      // Ignore if Popover API is unavailable or blocked
    }
  }

  function hideTopLayerPopover(el: HTMLElement): void {
    if (typeof el.hidePopover !== "function") {
      return;
    }
    try {
      if (el.matches(":popover-open")) {
        el.hidePopover();
      }
    } catch {
      // Ignore if Popover API is unavailable or already closed
    }
  }

  function isOverlayVisible(): boolean {
    const overlay = document.getElementById(OVERLAY_ID);
    return Boolean(overlay && overlay.style.display !== "none");
  }

  function hideOverlay(): void {
    isDragging = false;
    const overlay = document.getElementById(
      OVERLAY_ID,
    ) as HTMLDivElement | null;
    const box = document.getElementById(BOX_ID);
    if (box) {
      box.style.display = "none";
    }
    if (overlay) {
      hideTopLayerPopover(overlay);
      overlay.style.setProperty("display", "none", "important");
      const defaultHost = getOverlayDefaultHost();
      if (defaultHost && overlay.parentElement !== defaultHost) {
        defaultHost.appendChild(overlay);
      }
    }
  }

  function ensureOverlay(): HTMLDivElement {
    let overlay = document.getElementById(OVERLAY_ID) as HTMLDivElement | null;
    if (overlay) {
      return overlay;
    }

    overlay = document.createElement("div");
    overlay.id = OVERLAY_ID;
    overlay.setAttribute("popover", "manual");
    applyImportantStyles(overlay, {
      position: "fixed",
      inset: "0",
      width: "100%",
      height: "100%",
      "max-width": "none",
      "max-height": "none",
      margin: "0",
      padding: "0",
      border: "none",
      outline: "none",
      overflow: "visible",
      background: "rgba(15, 23, 42, 0.35)",
      "z-index": "2147483647",
      cursor: "crosshair",
      "user-select": "none",
      "-webkit-user-select": "none",
      // Explicit pointer-events defeats `body { pointer-events: none }` used by modal libraries (e.g. Radix UI).
      "pointer-events": "auto",
      display: "none",
    });

    const hint = document.createElement("div");
    hint.id = HINT_ID;
    hint.textContent = t(
      "capture_overlay_hint",
      "Drag across a QR code · Press Esc to cancel",
    );
    applyImportantStyles(hint, {
      position: "fixed",
      top: "20px",
      left: "50%",
      transform: "translateX(-50%)",
      margin: "0",
      padding: "8px 16px",
      "border-radius": "999px",
      background: "rgba(15, 23, 42, 0.9)",
      color: "#f8fafc",
      "font-size": "13px",
      "font-family": "system-ui, -apple-system, sans-serif",
      "box-shadow": "0 8px 24px rgba(0, 0, 0, 0.3)",
      "pointer-events": "none",
    });
    overlay.appendChild(hint);

    const box = document.createElement("div");
    box.id = BOX_ID;
    applyImportantStyles(box, {
      position: "fixed",
      "box-sizing": "border-box",
      margin: "0",
      padding: "0",
      border: "2px solid #38bdf8",
      background: "rgba(56, 189, 248, 0.14)",
      "box-shadow": "0 0 0 1px rgba(15, 23, 42, 0.35)",
      display: "none",
      "pointer-events": "none",
    });
    overlay.appendChild(box);

    const stopBubble = (e: Event) => {
      e.stopPropagation();
    };
    overlay.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    overlay.addEventListener("pointerdown", stopBubble);
    overlay.addEventListener("pointermove", stopBubble);
    overlay.addEventListener("pointerup", stopBubble);
    overlay.addEventListener("click", stopBubble);

    overlay.addEventListener("mousedown", (e) => {
      if (e.button !== 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      box.style.left = `${startX}px`;
      box.style.top = `${startY}px`;
      box.style.width = "1px";
      box.style.height = "1px";
      box.style.display = "block";
    });

    const host = getOverlayDefaultHost();
    host?.appendChild(overlay);
    return overlay;
  }

  function showOverlay(): void {
    const overlay = ensureOverlay();
    const host = getActiveModalDialog() ?? getOverlayDefaultHost();
    if (
      host &&
      (overlay.parentElement !== host || host.lastElementChild !== overlay)
    ) {
      hideTopLayerPopover(overlay);
      host.appendChild(overlay);
    }
    overlay.style.setProperty("display", "block", "important");
    showTopLayerPopover(overlay);
  }

  window.addEventListener(
    "mousemove",
    (e: MouseEvent) => {
      if (!isDragging) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const box = document.getElementById(BOX_ID);
      if (!box) {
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
    },
    true,
  );

  window.addEventListener(
    "mouseup",
    (e: MouseEvent) => {
      if (!isDragging || e.button !== 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      isDragging = false;
      const left = Math.min(startX, e.clientX) + 1;
      const top = Math.min(startY, e.clientY) + 1;
      const width = Math.abs(startX - e.clientX) - 1;
      const height = Math.abs(startY - e.clientY) - 1;

      hideOverlay();

      if (width < 8 || height < 8) {
        return;
      }

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          window.setTimeout(() => {
            chrome.runtime.sendMessage({
              action: "getCapture",
              info: { left, top, width, height },
            });
          }, 32);
        });
      });
    },
    true,
  );

  window.addEventListener("blur", () => {
    if (isDragging) {
      hideOverlay();
    }
  });

  function decodeCapturedRegion(
    url: string,
    left: number,
    top: number,
    width: number,
    height: number,
  ): void {
    const img = new Image();
    img.onload = () => {
      const viewportWidth =
        document.documentElement?.clientWidth || window.innerWidth || 1;
      const viewportHeight =
        document.documentElement?.clientHeight || window.innerHeight || 1;
      const ratioX = img.width / viewportWidth;
      const ratioY = img.height / viewportHeight;
      const sx = Math.max(0, Math.floor(left * ratioX));
      const sy = Math.max(0, Math.floor(top * ratioY));
      const sw = Math.min(img.width - sx, Math.ceil(width * ratioX));
      const sh = Math.min(img.height - sy, Math.ceil(height * ratioY));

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
    if (
      active instanceof HTMLInputElement &&
      allowedTypes.has(active.type) &&
      isEditableVisible(active)
    ) {
      if (canOverwrite(active)) {
        setInputValue(active, code);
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

  window.addEventListener(
    "keydown",
    (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }
      if (isOverlayVisible()) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        hideOverlay();
      }
    },
    true,
  );

  chrome.runtime.onMessage.addListener(
    (message: TabMessage, _sender, sendResponse) => {
      switch (message.action) {
        case "capture": {
          showOverlay();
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
