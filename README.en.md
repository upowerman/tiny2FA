<div align="center">

<img src="./public/images/icon128.png" alt="Tiny2FA Authenticator Logo" width="84" height="84" />

# Tiny2FA Authenticator

**A lightweight, 100% offline MV3 two-factor authentication (2FA / OTP) browser extension**

Edge / Chrome / Firefox · Native Web Crypto · Zero Network Requests · Browser Profile Sync

[简体中文](./README.md) | **English**

[![Microsoft Edge Add-ons](https://img.shields.io/badge/Edge%20Add--ons-Install-0078D7?style=flat-square&logo=microsoftedge&logoColor=white)](https://microsoftedge.microsoft.com/addons/detail/tiny2fa-authenticator/jpcokajaijlillgnidchnfgmacailjem)
[![GitHub Release](https://img.shields.io/github/v/release/upowerman/tiny2FA?style=flat-square&label=Release&color=0ea5e9)](https://github.com/upowerman/tiny2FA/releases/latest)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3%20%C2%B7%20100%25%20Offline-10b981?style=flat-square)](./wxt.config.ts)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate?style=flat-square)](./LICENSE)

</div>

---

## Installation

### 1. Microsoft Edge Add-ons (Recommended)

Install directly from the official Microsoft Edge Add-ons store for automatic updates:

👉 **[Install Tiny2FA Authenticator on Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/tiny2fa-authenticator/jpcokajaijlillgnidchnfgmacailjem)**

### 2. Chrome / Firefox / Manual Packages

Download prebuilt archives from [GitHub Releases](https://github.com/upowerman/tiny2FA/releases/latest):

- **Edge / Chrome**: Download `tiny2fa-*-edge.zip` or `tiny2fa-*-chrome.zip`, extract it, open `edge://extensions` or `chrome://extensions`, enable **Developer mode**, and click **Load unpacked**.
- **Firefox (MV3)**: Download `tiny2fa-*-firefox.zip` and load it via `about:debugging#/runtime/this-firefox` for temporary debugging, or sign it for permanent distribution.

---

## Why Tiny2FA

Many legacy 2FA browser extensions are either unmaintained—carrying heavy MV2 compatibility shims and third-party crypto bundles—or bloated with cloud drive OAuth integrations and broad website permissions.

Tiny2FA focuses on doing one thing well: **providing a fast, lightweight, strictly offline, and cross-device-syncable 2FA experience with zero external network calls.**

---

## Key Features

- **Multi-Protocol OTP Generation**
  - Supports **TOTP** (time-based), **HOTP** (counter-based), **Hex**, **HHex**, **Steam Guard**, and **Battle.net**, following RFC 4226 and RFC 6238.
- **Native Browser Profile Sync**
  - No third-party cloud drives or custom sync servers required. Switch seamlessly between **local storage (`local`)** and **browser profile sync (`sync`)** with one-click safe migration across devices signed into the same Edge / Chrome account.
- **Native Web Crypto Vault (v4)**
  - 100% powered by browser-native `crypto.subtle`: `PBKDF2-HMAC-SHA256` (600,000 iterations) and `AES-256-GCM` authenticated encryption with a unique 12-byte random IV per record.
  - Session keys stay in memory-only `chrome.storage.session` with `alarms`-based auto-lock and strict **Fail-Closed** semantics—never downgrading to plaintext or permitting imports while locked.
- **Strict Offline & Minimal Permissions**
  - Zero external network requests; no `host_permissions`, `oauth2`, `identity`, `sandbox`, `unsafe-eval`, or `wasm-unsafe-eval`.
  - Uses `activeTab` + `scripting` on demand only when you trigger QR capture or autofill, without reading or mutating host page storage.
- **Full Import & Backup Channels**
  - Add or restore accounts via **on-page QR region capture**, **batch QR image upload**, **Google Authenticator `otpauth-migration://`**, **standard `otpauth://` URIs**, and **Tiny2FA v4 encrypted JSON / compatible plain JSON** backups.
- **Polished UX & Localization**
  - **Light / Dark / System / Compact** themes; label-boundary domain matching (preventing substring spoofing such as `evil-github.com`); keyboard shortcuts (`scan-qr`, `autofill`), one-click copy, autofill, account pinning, and QR sharing.
  - Localized in **English (`en`)**, **Simplified Chinese (`zh_CN`)**, and **Traditional Chinese (`zh_TW`)**.

---

## Architecture

Tiny2FA enforces strict unidirectional layering (see [AGENTS.md](./AGENTS.md)):

```text
src/
├── core/                  # Pure domain layer (zero chrome / browser / wxt / DOM imports)
│   ├── otp.ts             # TOTP / HOTP / Steam / Battle.net / Hex generators
│   ├── crypto.ts          # PBKDF2-SHA256 (600k) + AES-256-GCM vault encryption
│   ├── otpauth.ts         # otpauth:// URI parser & serializer
│   ├── migration.ts       # Google Authenticator otpauth-migration:// protobuf decoder
│   ├── domain.ts          # Boundary-safe hostname matching
│   └── backup.ts          # v4 encrypted / plain JSON backup schemas via Valibot
├── platform/              # Extension adapters (storage / messages / tabs / i18n)
├── entrypoints/           # MV3 entrypoints (background.ts / content-capture.ts / popup / import / options / permissions)
└── ui/                    # React 19 + Tailwind CSS v4 components & Zustand store
```

---

## Tech Stack

| Area | Choice | Notes |
| :--- | :--- | :--- |
| **Extension Framework** | [WXT](https://wxt.dev/) | Vite-powered MV3 manifest, multi-browser builds & `wxt submit` |
| **UI & State** | React 19 + TypeScript Strict | Tailwind CSS v4 + Zustand |
| **Validation** | Valibot | Lightweight runtime schema validation |
| **Cryptography** | Native Web Crypto API | `HMAC-SHA1/256/512`, `PBKDF2-SHA256`, `AES-256-GCM` |
| **Quality Gate** | Biome + Vitest + Playwright | Linting, unit tests, MV3 bundle security audit & 12 browser E2E checks |

---

## Development & Verification

```bash
# Install dependencies
npm install

# Start local dev mode (Edge HMR; also supports dev:chrome / dev:firefox)
npm run dev

# Full verification gate: typecheck -> biome -> vitest -> edge build -> MV3 security audit
npm run verify

# Run 12 end-to-end tests in a real Chromium extension context
npm run test:e2e

# Build production bundles and distribution archives
npm run build:edge       # Output to .output/edge-mv3
npm run zip:edge         # Generate .output/tiny2fa-*-edge.zip
npm run zip:chrome       # Generate .output/tiny2fa-*-chrome.zip
npm run zip:firefox      # Generate .output/tiny2fa-*-firefox.zip
```

### Automated Release Pipeline

The repository includes a [GitHub Actions release workflow](./.github/workflows/release.yml): pushing a `v*` tag automatically runs `npm run verify`, packages Edge / Chrome / Firefox archives, publishes a GitHub Release, and submits the Edge package via the Microsoft Edge Publish API v1.1 (`wxt submit`).

---

## Further Reading

- Engineering write-up (in Chinese): [Building a Lightweight Offline MV3 2FA Extension: From Cross-Device Sync to Automated Store Publishing](https://blog.yunitytech.top/post/tiny2fa-offline-mv3-extension-engineering/)

## License & Acknowledgments

Licensed under the [MIT License](./LICENSE). Protocol compatibility and base localization inspiration originate from [Authenticator-Extension/Authenticator](https://github.com/Authenticator-Extension/Authenticator) (MIT).
