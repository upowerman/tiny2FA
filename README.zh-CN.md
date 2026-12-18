<div align="center">

<img src="./public/images/icon128.png" alt="Tiny2FA Authenticator Logo" width="84" height="84" />

# Tiny2FA Authenticator

**Lightweight, 100% offline MV3 two-factor authentication (2FA / OTP) browser extension**

Edge / Chrome / Firefox · Native Web Crypto · Zero Network Requests · Browser Account Sync

[English](./README.md) | **简体中文**

[![Microsoft Edge Add-ons](https://img.shields.io/badge/Edge%20Add--ons-立即安装-0078D7?style=flat-square&logo=microsoftedge&logoColor=white)](https://microsoftedge.microsoft.com/addons/detail/tiny2fa-authenticator/jpcokajaijlillgnidchnfgmacailjem)
[![GitHub Release](https://img.shields.io/github/v/release/upowerman/tiny2FA?style=flat-square&label=Release&color=0ea5e9)](https://github.com/upowerman/tiny2FA/releases/latest)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3%20%C2%B7%20100%25%20Offline-10b981?style=flat-square)](./wxt.config.ts)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate?style=flat-square)](./LICENSE)

</div>

---

## 安装使用

### 1. Microsoft Edge 商店（推荐）

前往 Microsoft Edge Add-ons 官方页面直接安装，后续支持自动更新：

👉 **[安装 Tiny2FA Authenticator（Microsoft Edge Add-ons）](https://microsoftedge.microsoft.com/addons/detail/tiny2fa-authenticator/jpcokajaijlillgnidchnfgmacailjem)**

### 2. Chrome / Firefox / 离线包安装

前往 [GitHub Releases](https://github.com/upowerman/tiny2FA/releases/latest) 下载对应浏览器构建包：

- **Edge / Chrome**：下载 `tiny2fa-*-edge.zip` 或 `tiny2fa-*-chrome.zip`，解压后在 `edge://extensions` / `chrome://extensions` 开启 **开发者模式**，点击 **加载解压缩的扩展** 导入。
- **Firefox（MV3）**：下载 `tiny2fa-*-firefox.zip`，在 `about:debugging#/runtime/this-firefox` 中作为临时附加组件加载调试，或自行打包签名。

---

## 为什么做 Tiny2FA

许多传统 2FA 浏览器扩展要么长期停更、背负老旧 MV2 补丁与第三方加密库包袱，要么功能过度膨胀、接入第三方网盘 OAuth 并申请广泛的域名权限。

Tiny2FA 专注于一件事：**在不引入任何外部网络请求的前提下，提供轻量、安全、顺手且支持换机同步的日常 2FA 体验。**

---

## 核心特性

- **多协议 OTP 生成**
  - 支持 **TOTP**（基于时间）、**HOTP**（基于计数器）、**Hex**、**HHex**、**Steam Guard** 与 **Battle.net**，严格遵循 RFC 4226 / RFC 6238 标准。
- **浏览器账号原生跨设备同步**
  - 无需第三方网盘或自建服务器，支持在 **本地存储（`local`）** 与 **浏览器账号同步（`sync`）** 之间一键安全迁移；登录同一 Edge / Chrome 账号即可在不同电脑间自动同步数据。
- **原生 Web Crypto 保管库加密（v4）**
  - 全部密码学运算基于浏览器原生 `crypto.subtle`：`PBKDF2-HMAC-SHA256`（600,000 次迭代）+ 每条记录独立随机 12 字节 IV 的 `AES-256-GCM` 认证加密。
  - 会话密钥仅存于内存级 `chrome.storage.session`，配合 `alarms` 实现空闲自动锁库，并贯彻 **Fail-Closed** 原则——锁定状态下拒绝一切明文降级写入与未解锁导入。
- **严格纯离线与最小权限边界**
  - 零外部网络请求，严禁 `host_permissions`、`oauth2`、`identity`、`sandbox` 及 `unsafe-eval` / `wasm-unsafe-eval`。
  - 仅在用户主动触发网页扫码或自动填充时，通过 `activeTab` + `scripting` 按需注入当前页面，不读写宿主页面存储。
- **全通道导入与备份**
  - 支持**网页框选扫码**、**本地二维码图片批量导入**、**Google Authenticator 迁移二维码 / `otpauth-migration://`**、**标准 `otpauth://` 文本**，以及 **Tiny2FA v4 加密 JSON / 兼容明文 JSON** 导入导出。
- **细节体验与多语言**
  - 支持 **浅色 / 深色 / 跟随系统 / 紧凑** 模式；基于标签边界的域名防绕过匹配（杜绝 `evil-github.com` 子串误匹配）；支持快捷键（`scan-qr`、`autofill`）、一键复制、自动填充、置顶与二维码分享。
  - 内置 **简体中文（`zh_CN`）**、**繁体中文（`zh_TW`）** 与 **英文（`en`）** 完整界面本地化。

---

## 架构概览

项目遵循严格的单向依赖分层（详见 [AGENTS.md](./AGENTS.md)）：

```text
src/
├── core/                  # 纯域层（零 chrome / browser / wxt / DOM 依赖）
│   ├── otp.ts             # TOTP / HOTP / Steam / Battle.net / Hex 算法
│   ├── crypto.ts          # PBKDF2-SHA256 (600k) + AES-256-GCM 认证加解密
│   ├── otpauth.ts         # otpauth:// URI 解析与序列化
│   ├── migration.ts       # Google Authenticator otpauth-migration:// Protobuf 解码
│   ├── domain.ts          # 域名标签边界防绕过匹配
│   └── backup.ts          # v4 加密 / 明文 JSON 备份 Valibot Schema 校验
├── platform/              # 扩展平台适配层（storage / messages / tabs / i18n）
├── entrypoints/           # MV3 入口（background.ts / content-capture.ts / popup / import / options / permissions）
└── ui/                    # React 19 + Tailwind CSS v4 组件与 Zustand 状态管理
```

---

## 技术栈

| 领域 | 选型 | 说明 |
| :--- | :--- | :--- |
| **扩展框架** | [WXT](https://wxt.dev/) | Vite 驱动 + 声明式 MV3 Manifest + 多目标打包 / `wxt submit` |
| **前端界面** | React 19 + TypeScript Strict | 强类型组件、Tailwind CSS v4 样式系统、Zustand 状态管理 |
| **数据校验** | Valibot | 轻量运行期 Schema 校验与备份解析 |
| **密码学** | 原生 Web Crypto API | `HMAC-SHA1/256/512`、`PBKDF2-SHA256`、`AES-256-GCM` |
| **质量门禁** | Biome + Vitest + Playwright | 代码规范、单元测试、MV3 产物安全审计与 12 项真实浏览器 E2E |

---

## 本地开发与验证

```bash
# 安装依赖
npm install

# 启动本地开发模式（Edge HMR，也可使用 dev:chrome / dev:firefox）
npm run dev

# 全量校验门禁：typecheck → biome → vitest → edge 构建 → MV3 安全审计
npm run verify

# 启动真实 Chromium 扩展端到端测试（12 项全流程 E2E）
npm run test:e2e

# 构建各浏览器生产包与发布压缩包
npm run build:edge       # 输出至 .output/edge-mv3
npm run zip:edge         # 生成 .output/tiny2fa-*-edge.zip
npm run zip:chrome       # 生成 .output/tiny2fa-*-chrome.zip
npm run zip:firefox      # 生成 .output/tiny2fa-*-firefox.zip
```

### 自动化发布流水线

仓库已配置 [GitHub Actions 发布工作流](./.github/workflows/release.yml)：推送 `v*` 版本标签后，自动执行 `npm run verify`、构建 Edge / Chrome / Firefox 发行包、生成 GitHub Release，并通过 Microsoft Edge Publish API v1.1（`wxt submit`）自动提交商店更新审核。

---

## 延伸阅读

- 开发复盘文章：[自己动手写一个轻量 MV3 2FA 扩展：从跨设备同步痛点到自动上架](https://blog.yunitytech.top/post/tiny2fa-offline-mv3-extension-engineering/)

## 开源协议与致谢

本项目基于 [MIT License](./LICENSE) 开源。核心协议兼容性与初始多语言词条灵感来源于上游开源项目 [Authenticator-Extension/Authenticator](https://github.com/Authenticator-Extension/Authenticator)（MIT）。
