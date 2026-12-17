# Tiny2FA — AI-Native Engineering Guide

Tiny2FA is a lightweight, offline-first MV3 2FA browser extension built with **WXT + React 19 + TypeScript Strict + Tailwind CSS v4 + Zustand + Valibot + Native Web Crypto API**.

## Architecture Boundaries (Mandatory)

1. **`src/core/` — Pure Domain Layer (Zero Browser/DOM Dependencies)**
   - MUST NOT import `chrome`, `browser`, `wxt`, `window`, or `document`.
   - Uses only standard Web APIs (`crypto.subtle`, `TextEncoder`, `TextDecoder`, `URLSearchParams`, `Uint8Array`).
   - Contains OTP generation (`TOTP`/`HOTP`/`Hex`/`HHex`/`Steam`/`Battle.net`), native Web Crypto vault encryption (`PBKDF2-HMAC-SHA256` 600,000 iterations + `AES-256-GCM`), `otpauth://` and Google Authenticator `otpauth-migration://` parsers, domain matching, and Valibot backup/storage schemas.
   - Every change in `src/core/` MUST be covered by unit tests in `src/core/**/*.test.ts`.

2. **`src/platform/` — Extension Platform Adapters**
   - Encapsulates `chrome.storage` (`local` / `sync` / `session` / `managed`), typed runtime messaging protocol (`src/platform/messages.ts`), tab/script injection helpers, clipboard, and i18n helper.
   - All runtime messages MUST be declared in the discriminated union in `src/platform/messages.ts`.
   - Background handlers MUST verify `sender.id === chrome.runtime.id` and enforce `!sender.tab` for privileged actions (`cacheKey`, `lock`, `resetAutolock`, `updateContextMenu`, `setContentTab`).

3. **`src/entrypoints/` & `src/ui/` — Presentation & Extension Entrypoints**
   - `entrypoints/background.ts`: MV3 Service Worker (stateless across restarts; session state lives in `chrome.storage.session`).
   - `entrypoints/content.ts`: On-demand injected script for QR region capture and code autofill (never mutates host `sessionStorage` or overwrites `window.onkeydown`).
   - `entrypoints/popup/`, `entrypoints/import/`, `entrypoints/options/`, `entrypoints/permissions/`: React 19 + Tailwind v4 pages.

## Security & Offline Invariants

- **Strict Offline**: Zero external network requests, zero `host_permissions`, zero OAuth / cloud backup code, zero `XMLHttpRequest` in Service Worker.
- **Strict CSP**: No `unsafe-eval`, no `wasm-unsafe-eval`, no `sandbox` pages.
- **Fail-Closed Encryption**: Never write plaintext secrets when a vault master password is configured.

## Verification Gate

Always run before finishing any change:

```bash
npm run verify
```

This runs: `tsc --noEmit` → `biome check .` → `vitest run` → `wxt build -b edge` → `node scripts/audit-bundle.mjs .output/edge-mv3`.
