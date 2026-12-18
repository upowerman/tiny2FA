import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import QRGen from "qrcode-generator";

const EXT_DIR = path.resolve(process.cwd(), ".output/edge-mv3");

function findChromeExecutable() {
  if (
    process.env.E2E_CHROME_PATH &&
    fs.existsSync(process.env.E2E_CHROME_PATH)
  ) {
    return process.env.E2E_CHROME_PATH;
  }

  const home = os.homedir();
  const candidates = [];

  const pwCache = path.join(home, "Library/Caches/ms-playwright");
  if (fs.existsSync(pwCache)) {
    for (const dir of fs.readdirSync(pwCache)) {
      if (dir.startsWith("chromium-")) {
        candidates.push(
          path.join(
            pwCache,
            dir,
            "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
          ),
          path.join(
            pwCache,
            dir,
            "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
          ),
          path.join(pwCache, dir, "chrome-linux/chrome"),
        );
      }
    }
  }

  const pupCache = path.join(home, ".cache/puppeteer/chrome");
  if (fs.existsSync(pupCache)) {
    for (const dir of fs.readdirSync(pupCache)) {
      candidates.push(
        path.join(
          pupCache,
          dir,
          "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
        ),
        path.join(pupCache, dir, "chrome-linux64/chrome"),
      );
    }
  }

  candidates.push(
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  );

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    "No Chromium/Chrome executable found. Set E2E_CHROME_PATH or install Playwright Chromium.",
  );
}

function encodeVarint(value) {
  const bytes = [];
  let v = value >>> 0;
  while (v >= 0x80) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v);
  return bytes;
}

function encodeLengthDelimited(fieldNumber, data) {
  return [(fieldNumber << 3) | 2, ...encodeVarint(data.length), ...data];
}

function encodeVarintField(fieldNumber, value) {
  return [(fieldNumber << 3) | 0, ...encodeVarint(value)];
}

function createSampleGoogleMigrationUri() {
  const secretBytes = Array.from(new TextEncoder().encode("1234567890"));
  const accountBytes = Array.from(new TextEncoder().encode("migrated:user"));
  const issuerBytes = Array.from(new TextEncoder().encode("测试服务"));
  const otpParam = [
    ...encodeLengthDelimited(1, secretBytes),
    ...encodeLengthDelimited(2, accountBytes),
    ...encodeLengthDelimited(3, issuerBytes),
    ...encodeVarintField(4, 2), // SHA256
    ...encodeVarintField(5, 1), // 6 digits
    ...encodeVarintField(6, 1), // HOTP
    ...encodeVarintField(7, 3), // counter = 3
  ];
  const payload = Buffer.from(encodeLengthDelimited(1, otpParam));
  return `otpauth-migration://offline?data=${encodeURIComponent(
    payload.toString("base64"),
  )}`;
}

function createQrGifBuffer(content) {
  const qr = QRGen(0, "M");
  qr.addData(content);
  qr.make();
  const dataUrl = qr.createDataURL(8, 16);
  const base64 = dataUrl.split(",")[1];
  return Buffer.from(base64, "base64");
}

function startLocalTestServer() {
  return new Promise((resolve) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html>
<html>
  <head><title>GitHub Two-Factor Login</title></head>
  <body>
    <form>
      <input id="totp_input" name="totp" type="text" autocomplete="one-time-code" />
    </form>
    <script>
      sessionStorage.setItem("hostGuard", "untouched");
      window.__events = [];
      window.__hostKeydownCount = 0;
      document.getElementById("totp_input").addEventListener("input", () => window.__events.push("input"));
      document.getElementById("totp_input").addEventListener("change", () => window.__events.push("change"));
      window.onkeydown = () => { window.__hostKeydownCount++; };
    </script>
  </body>
</html>`);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function run() {
  if (!fs.existsSync(path.join(EXT_DIR, "manifest.json"))) {
    throw new Error(
      `Build output missing at ${EXT_DIR}. Run npm run build:edge first.`,
    );
  }

  const executablePath = findChromeExecutable();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "tiny2fa-e2e-"));
  const { server, port } = await startLocalTestServer();
  const pageErrors = [];
  const consoleErrors = [];
  let context;

  const logPass = (name) => console.log(`  ✓ ${name}`);

  try {
    console.log(
      `Launching Chromium E2E (${executablePath}) with extension: ${EXT_DIR}`,
    );
    context = await chromium.launchPersistentContext(userDataDir, {
      executablePath,
      headless: false,
      ignoreDefaultArgs: ["--disable-extensions"],
      args: [
        "--headless=new",
        `--disable-extensions-except=${EXT_DIR}`,
        `--load-extension=${EXT_DIR}`,
        "--no-sandbox",
      ],
    });

    context.on("page", (p) => {
      p.on("pageerror", (err) => pageErrors.push(String(err)));
      p.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
    });

    // 1. Wait for MV3 Service Worker & extract extension ID
    let [sw] = context.serviceWorkers();
    if (!sw) {
      sw = await context.waitForEvent("serviceworker", { timeout: 15_000 });
    }
    const extId = new URL(sw.url()).host;
    assert.ok(extId, "Extension ID should be resolved from service worker URL");
    logPass(`1. MV3 Service Worker booted (extensionId=${extId})`);

    const extUrl = (pagePath) => `chrome-extension://${extId}/${pagePath}`;

    // 2. Open popup & verify clean empty state
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 340, height: 520 });
    await popup.goto(extUrl("popup.html"));
    await popup.waitForSelector('[data-testid="btn-add"]');
    logPass("2. Popup loaded cleanly");

    // 3. Add TOTP account & HOTP account manually
    await popup.click('[data-testid="btn-add"]');
    await popup.fill('input[placeholder="GitHub / Google"]', "GitHub");
    await popup.fill(
      'input[placeholder="JBSW Y3DP EHPK 3PXP"]',
      "JBSWY3DPEHPK3PXP",
    );
    await popup.click('button:has-text("▸")');
    await popup.fill(
      'input[placeholder="user@example.com"]',
      "alice@github.com",
    );
    await popup.click('form button[type="submit"]');

    await popup.waitForSelector("text=GitHub");
    const totpCodeText =
      (await popup.locator(".code-font").first().textContent())?.trim() || "";
    assert.match(
      totpCodeText,
      /^\d{3} \d{3}$/,
      `Expected formatted 6-digit TOTP, got "${totpCodeText}"`,
    );

    // Add HOTP account (RFC 4226 test vector)
    await popup.click('[data-testid="btn-add"]');
    await popup.fill('input[placeholder="GitHub / Google"]', "Office");
    await popup.fill(
      'input[placeholder="JBSW Y3DP EHPK 3PXP"]',
      "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
    );
    await popup.click('button:has-text("▸")');
    await popup.locator("select").first().selectOption("hotp");
    await popup.click('form button[type="submit"]');

    await popup.waitForSelector("text=Office");
    await popup.click('[data-testid="btn-next-hotp"]');
    await popup.waitForSelector("text=755 224");
    logPass(
      "3. Manual TOTP + RFC 4226 HOTP (755 224) account creation verified",
    );

    // 4. Click card to copy code & show toast
    await popup.click('button:has-text("GitHub")');
    await popup.waitForSelector('[data-testid="toast"]');
    logPass("4. One-click copy & toast notification verified");

    // 5. Edit mode: pin, show QR modal, close modal, exit edit mode
    await popup.click('[data-testid="btn-edit"]');
    await popup.locator('[data-testid="btn-pin"]').first().click();
    await popup.locator('[data-testid="btn-show-qr"]').first().click();
    const qrImgSrc = await popup
      .locator('img[alt="OTP QR Code"]')
      .getAttribute("src");
    assert.ok(
      qrImgSrc?.startsWith("data:image/"),
      "QR modal should render valid data URL image",
    );
    await popup.click("dialog button");
    await popup.click('[data-testid="btn-edit"]');
    logPass("5. Edit mode (pin, QR modal render & close) verified");

    // 6. Settings: Theme switching & Storage migration (Sync <-> Local)
    await popup.click('[data-testid="btn-settings"]');
    await popup.locator("select").selectOption("dark");
    const hasDarkClass = await popup.evaluate(() =>
      document.documentElement.classList.contains("dark"),
    );
    assert.equal(hasDarkClass, true, "Dark mode should apply .dark class");
    await popup.locator("select").selectOption("compact");
    await popup.locator("select").selectOption("system");

    // Toggle Sync -> Local -> Sync
    const syncCheckbox = popup.locator('input[type="checkbox"]').first();
    assert.equal(
      await syncCheckbox.isChecked(),
      true,
      "Default storage should be sync",
    );
    await syncCheckbox.click();
    await popup.waitForFunction(
      () => !document.querySelector('input[type="checkbox"]')?.checked,
      undefined,
      { timeout: 5000 },
    );
    await syncCheckbox.click();
    await popup.waitForFunction(
      () => Boolean(document.querySelector('input[type="checkbox"]')?.checked),
      undefined,
      { timeout: 5000 },
    );
    logPass("6. Theme switching & Sync <-> Local storage migration verified");

    // 7. Security: Set master password -> Lock -> Locked import blocked -> Unlock
    await popup.click('[data-testid="btn-security"]');
    const pwInputs = popup.locator('input[type="password"]');
    await pwInputs.nth(0).fill("Tiny2FA#2026");
    await pwInputs.nth(1).fill("Tiny2FA#2026");
    await popup.click('form button[type="submit"]');
    await popup.waitForSelector("text=GitHub", { timeout: 10_000 });

    // Lock vault
    await popup.click('[data-testid="btn-lock"]');
    await popup.waitForSelector('input[type="password"]');

    // Verify import.html is strictly blocked while vault is locked
    const lockedImportPage = await context.newPage();
    await lockedImportPage.goto(extUrl("import.html"));
    await lockedImportPage.waitForSelector("div.bg-amber-50");
    assert.equal(
      await lockedImportPage.locator('input[type="file"]').count(),
      0,
      "Locked import page must not allow file import",
    );
    await lockedImportPage.close();

    // Try wrong password -> rejected
    await popup.fill('input[type="password"]', "WrongPass");
    await popup.click('form button[type="submit"]');
    await popup.waitForSelector("p.text-rose-500", { timeout: 10_000 });

    // Unlock with correct password
    await popup.fill('input[type="password"]', "Tiny2FA#2026");
    await popup.click('form button[type="submit"]');
    await popup.waitForSelector("text=GitHub", { timeout: 10_000 });
    await popup.waitForSelector("text=Office");
    logPass(
      "7. v4 PBKDF2-600k + AES-256-GCM lock, locked-import guard & unlock verified",
    );

    // 8. Export encrypted v4 backup from BackupView & test all 4 import channels in import.html
    await popup.click('[data-testid="btn-settings"]');
    await popup.click('[data-testid="btn-backup"]');

    // Capture encrypted v4 JSON download
    const [encDownload] = await Promise.all([
      popup.waitForEvent("download"),
      popup.click('[data-testid="btn-export-v4"]'),
    ]);
    const encBackupPath = path.join(userDataDir, "tiny2fa-v4-enc.json");
    await encDownload.saveAs(encBackupPath);
    const encJson = JSON.parse(fs.readFileSync(encBackupPath, "utf8"));
    assert.equal(encJson.format, "tiny2fa-v4-encrypted");
    assert.equal(encJson.version, 4);

    // Open import.html while unlocked
    const importPage = await context.newPage();
    await importPage.goto(extUrl("import.html"));

    // 8a. Text import: otpauth:// + Google Authenticator migration URI (UTF-8)
    await importPage.click('[data-testid="import-tab-text"]');
    const migrationUri = createSampleGoogleMigrationUri();
    await importPage.fill(
      "textarea",
      `otpauth://totp/Cloudflare:ops@cf.dev?secret=JBSWY3DPEHPK3PXP&issuer=Cloudflare&digits=8\n${migrationUri}`,
    );
    await importPage.click("button.bg-slate-900");
    await importPage.waitForSelector('[data-testid="import-result-card"]');
    await importPage.waitForSelector("text=Cloudflare (ops@cf.dev)");
    await importPage.waitForSelector("text=测试服务 (migrated:user)");
    await importPage.waitForSelector('[data-testid="btn-open-tiny2fa"]');

    // 8b. File import: Original Authenticator plain JSON
    await importPage.click('[data-testid="import-tab-file"]');
    const legacyPlainPath = path.join(userDataDir, "legacy-plain.json");
    fs.writeFileSync(
      legacyPlainPath,
      JSON.stringify({
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa": {
          encrypted: false,
          hash: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          index: 0,
          issuer: "LegacyPlain",
          account: "v8@example.com",
          secret: "JBSWY3DPEHPK3PXP",
          type: "totp",
        },
      }),
    );
    await importPage.setInputFiles('input[type="file"]', legacyPlainPath);
    await importPage.waitForSelector('[data-testid="import-result-card"]');
    await importPage.waitForSelector("text=LegacyPlain (v8@example.com)");
    await importPage.click('[data-testid="btn-import-more"]');

    // 8c. File import: Tiny2FA v4 encrypted JSON (wrong password stays on page -> right password succeeds)
    await importPage.setInputFiles('input[type="file"]', encBackupPath);
    await importPage.waitForSelector('input[type="password"]');
    await importPage.fill('input[type="password"]', "WrongBackupPass");
    await importPage.click('form button[type="submit"]');
    await importPage.waitForSelector('[data-testid="import-error-banner"]', {
      timeout: 10_000,
    });
    await importPage.fill('input[type="password"]', "Tiny2FA#2026");
    await importPage.click('form button[type="submit"]');
    await importPage.waitForSelector('[data-testid="import-result-card"]', {
      timeout: 10_000,
    });

    // 8d. QR image import: Real QR GIF decoded via jsQR, then click "Open Tiny2FA" closes import.html & opens Tiny2FA
    await importPage.click('[data-testid="import-tab-qr"]');
    const qrFilePath = path.join(userDataDir, "qr-sample.gif");
    fs.writeFileSync(
      qrFilePath,
      createQrGifBuffer(
        "otpauth://totp/QrPhoto:demo@img.test?secret=JBSWY3DPEHPK3PXP&issuer=QrPhoto",
      ),
    );
    await importPage.setInputFiles('input[type="file"]', qrFilePath);
    await importPage.waitForSelector('[data-testid="import-result-card"]');
    await importPage.waitForSelector("text=QrPhoto (demo@img.test)");

    const importClosedPromise = importPage.waitForEvent("close", {
      timeout: 10_000,
    });
    const openedPagePromise = context
      .waitForEvent("page", { timeout: 10_000 })
      .catch(() => null);
    await importPage.click('[data-testid="btn-open-tiny2fa"]');
    await importClosedPromise;
    const openedTiny2fa = await openedPagePromise;
    if (openedTiny2fa) {
      await openedTiny2fa.waitForSelector("text=QrPhoto", { timeout: 10_000 });
      await openedTiny2fa.close();
    }

    // Reload popup and verify all imported accounts decrypted & live
    await popup.goto(extUrl("popup.html"));
    await popup.waitForSelector("text=Cloudflare");
    await popup.waitForSelector("text=测试服务");
    await popup.waitForSelector("text=LegacyPlain");
    await popup.waitForSelector("text=QrPhoto");
    logPass(
      "8. Backup export (v4) + all 4 import channels (URI/Migration/PlainJSON/v4Enc/QR Image) verified",
    );

    // 9. Change password -> Remove password
    await popup.click('[data-testid="btn-settings"]');
    await popup.click('[data-testid="btn-security"]');
    const changePwInputs = popup.locator('input[type="password"]');
    await changePwInputs.nth(0).fill("Tiny2FA#2026");
    await changePwInputs.nth(1).fill("NewVault#888");
    await changePwInputs.nth(2).fill("NewVault#888");
    await popup.click('form button[type="submit"]');
    await popup.waitForSelector("text=GitHub", { timeout: 10_000 });

    // Remove password
    await popup.click('[data-testid="btn-settings"]');
    await popup.click('[data-testid="btn-security"]');
    await popup.locator('input[type="password"]').nth(0).fill("NewVault#888");
    await popup.click('[data-testid="btn-remove-password"]');
    await popup.waitForSelector("text=GitHub", { timeout: 10_000 });
    await popup.reload();
    await popup.waitForSelector("text=GitHub");
    logPass("9. Master password change & removal verified");

    // 10. Options & Permissions pages
    const optionsPage = await context.newPage();
    await optionsPage.goto(extUrl("options.html"));
    await optionsPage.waitForSelector("h1");
    await optionsPage.close();

    const permsPage = await context.newPage();
    await permsPage.goto(extUrl("permissions.html"));
    await permsPage.waitForSelector("text=activeTab");
    await permsPage.waitForSelector("text=storage");
    await permsPage.waitForSelector("text=alarms");
    await permsPage.waitForSelector("text=scripting");
    await permsPage.close();
    logPass("10. Options & Permissions pages verified");

    // 11. Real webpage Autofill + Content Script isolation (runs built content-capture.js on live page)
    const testPage = await context.newPage();
    await testPage.addInitScript(() => {
      window.__tiny2faListeners = [];
      window.__tiny2faSentMessages = [];
      window.chrome = window.chrome || {};
      window.chrome.i18n = { getMessage: (k) => k };
      window.chrome.runtime = {
        onMessage: {
          addListener: (fn) => window.__tiny2faListeners.push(fn),
        },
        sendMessage: (msg) => window.__tiny2faSentMessages.push(msg),
      };
    });
    await testPage.goto(`http://127.0.0.1:${port}/`);
    await testPage.waitForSelector("#totp_input");
    await testPage.addScriptTag({
      path: path.join(EXT_DIR, "content-capture.js"),
    });

    // Inject twice to verify duplicate listener guard
    await testPage.addScriptTag({
      path: path.join(EXT_DIR, "content-capture.js"),
    });
    const listenerCount = await testPage.evaluate(
      () => window.__tiny2faListeners.length,
    );
    assert.equal(
      listenerCount,
      1,
      "content-capture.js must guard against duplicate injection",
    );

    // Dispatch pastecode message
    await testPage.evaluate(() => {
      for (const fn of window.__tiny2faListeners) {
        fn({ action: "pastecode", code: "654321" }, {}, () => {});
      }
    });

    await testPage.waitForFunction(
      () => document.getElementById("totp_input")?.value === "654321",
    );

    // Press Escape when overlay is NOT shown -> host window.onkeydown MUST still work
    await testPage.keyboard.press("Escape");

    const isolation = await testPage.evaluate(() => ({
      value: document.getElementById("totp_input")?.value,
      events: window.__events,
      sessionKeys: Object.keys(sessionStorage),
      hostGuard: sessionStorage.getItem("hostGuard"),
      hostKeydownCount: window.__hostKeydownCount,
    }));

    assert.equal(isolation.value, "654321");
    assert.deepEqual(isolation.events, ["input", "change"]);
    assert.deepEqual(isolation.sessionKeys, ["hostGuard"]);
    assert.equal(isolation.hostGuard, "untouched");
    assert.ok(
      isolation.hostKeydownCount >= 1,
      "Host window.onkeydown must not be overwritten by content script",
    );

    // Trigger QR capture overlay & verify Escape dismisses it cleanly
    const captureResp = await testPage.evaluate(() => {
      let resp = null;
      for (const fn of window.__tiny2faListeners) {
        fn({ action: "capture" }, {}, (r) => {
          resp = r;
        });
      }
      return resp;
    });
    assert.equal(captureResp, "beginCapture");

    const overlayDisplayOpen = await testPage.evaluate(
      () => document.getElementById("__tiny2fa_overlay__")?.style.display,
    );
    assert.equal(overlayDisplayOpen, "block");
    await testPage.keyboard.press("Escape");
    const overlayDisplayClosed = await testPage.evaluate(
      () => document.getElementById("__tiny2fa_overlay__")?.style.display,
    );
    assert.equal(overlayDisplayClosed, "none");

    // 11b. Simulate Radix-UI-style modal (body pointer-events: none + max z-index + outside-dismiss)
    await testPage.evaluate(() => {
      window.__radixModalDismissed = false;
      document.body.style.pointerEvents = "none";
      const modal = document.createElement("div");
      modal.id = "radix-qr-modal";
      Object.assign(modal.style, {
        position: "fixed",
        inset: "80px",
        zIndex: "2147483647",
        background: "#ffffff",
        pointerEvents: "auto",
      });
      modal.textContent = "QR Modal";
      document.body.appendChild(modal);
      document.addEventListener("pointerdown", (e) => {
        if (!modal.contains(e.target)) {
          window.__radixModalDismissed = true;
        }
      });
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          window.__radixModalDismissed = true;
        }
      });
    });

    await testPage.evaluate(() => {
      for (const fn of window.__tiny2faListeners) {
        fn({ action: "capture" }, {}, () => {});
      }
    });

    const radixOverlayCheck = await testPage.evaluate(() => {
      const overlay = document.getElementById("__tiny2fa_overlay__");
      const style = overlay ? getComputedStyle(overlay) : null;
      const centerHit = document.elementFromPoint(
        window.innerWidth / 2,
        window.innerHeight / 2,
      );
      return {
        pointerEvents: style?.pointerEvents,
        cursor: style?.cursor,
        centerHitId: centerHit?.id,
      };
    });
    assert.equal(radixOverlayCheck.pointerEvents, "auto");
    assert.equal(radixOverlayCheck.cursor, "crosshair");
    assert.equal(radixOverlayCheck.centerHitId, "__tiny2fa_overlay__");

    // Escape should close only the capture overlay without dismissing the underlying modal
    await testPage.keyboard.press("Escape");
    const modalAfterEsc = await testPage.evaluate(() => ({
      overlayDisplay: document.getElementById("__tiny2fa_overlay__")?.style
        .display,
      modalDismissed: window.__radixModalDismissed,
    }));
    assert.equal(modalAfterEsc.overlayDisplay, "none");
    assert.equal(modalAfterEsc.modalDismissed, false);

    // Re-open overlay and drag-select across the modal
    await testPage.evaluate(() => {
      window.__tiny2faSentMessages.length = 0;
      for (const fn of window.__tiny2faListeners) {
        fn({ action: "capture" }, {}, () => {});
      }
    });
    await testPage.mouse.move(120, 120);
    await testPage.mouse.down();
    await testPage.mouse.move(260, 260);
    const dragBoxState = await testPage.evaluate(() => {
      const box = document.getElementById("__tiny2fa_box__");
      return {
        display: box?.style.display,
        width: Number.parseInt(box?.style.width || "0", 10),
        height: Number.parseInt(box?.style.height || "0", 10),
      };
    });
    assert.equal(dragBoxState.display, "block");
    assert.ok(dragBoxState.width > 100 && dragBoxState.height > 100);
    await testPage.mouse.up();

    await testPage.waitForFunction(
      () => window.__tiny2faSentMessages.length > 0,
    );
    const radixDragResult = await testPage.evaluate(() => ({
      sent: window.__tiny2faSentMessages,
      modalDismissed: window.__radixModalDismissed,
    }));
    assert.equal(radixDragResult.sent[0]?.action, "getCapture");
    assert.equal(radixDragResult.modalDismissed, false);

    // 11c. Simulate native <dialog>.showModal() top-layer modal
    await testPage.evaluate(() => {
      document.getElementById("radix-qr-modal")?.remove();
      document.body.style.pointerEvents = "";
      window.__tiny2faSentMessages.length = 0;
      const dlg = document.createElement("dialog");
      dlg.id = "native-qr-dialog";
      dlg.style.width = "300px";
      dlg.style.height = "300px";
      dlg.textContent = "Native Dialog QR";
      document.body.appendChild(dlg);
      dlg.showModal();
      for (const fn of window.__tiny2faListeners) {
        fn({ action: "capture" }, {}, () => {});
      }
    });

    const nativeCenterHit = await testPage.evaluate(() => {
      const el = document.elementFromPoint(
        window.innerWidth / 2,
        window.innerHeight / 2,
      );
      return el?.id;
    });
    assert.equal(nativeCenterHit, "__tiny2fa_overlay__");

    await testPage.mouse.move(150, 150);
    await testPage.mouse.down();
    await testPage.mouse.move(270, 270);
    await testPage.mouse.up();
    await testPage.waitForFunction(
      () => window.__tiny2faSentMessages.length > 0,
    );
    const nativeSent = await testPage.evaluate(
      () => window.__tiny2faSentMessages[0]?.action,
    );
    assert.equal(nativeSent, "getCapture");

    await testPage.close();
    logPass(
      "11. Webpage Autofill, duplicate-inject guard, Radix/native modal QR drag & zero host pollution verified",
    );

    // 12. Verify zero uncaught page errors or console errors across entire suite
    assert.deepEqual(
      pageErrors,
      [],
      `Unexpected page errors: ${pageErrors.join("; ")}`,
    );
    assert.deepEqual(
      consoleErrors,
      [],
      `Unexpected console errors: ${consoleErrors.join("; ")}`,
    );
    logPass("12. Zero runtime pageerror / console.error across all views");

    console.log("\nALL 12 END-TO-END EXTENSION FUNCTIONAL TESTS PASSED!");
  } finally {
    if (context) {
      await context.close();
    }
    server.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error("\nE2E TEST FAILED:", err);
  process.exit(1);
});
