# Tiny2FA

Tiny2FA 是一个轻量、纯离线运行的现代 2FA 双重验证浏览器扩展（Edge / Chrome / Firefox MV3），采用 **AI-Native 全强类型架构**重构。

## 技术栈

- **扩展框架**：[WXT](https://wxt.dev/)（Vite + 声明式 MV3 Manifest）
- **前端界面**：React 19 + TypeScript Strict + Tailwind CSS v4 + Zustand
- **数据校验**：Valibot
- **原生密码学**：100% 浏览器原生 Web Crypto API（`HMAC-SHA1/256/512` + `PBKDF2-HMAC-SHA256` 600,000 次迭代 + `AES-256-GCM` 认证加密），零 `crypto-js`、零 WASM、零 `sandbox`、零 `unsafe-eval`
- **质量门禁**：Biome（Lint + Format）+ Vitest（毫秒级纯核心单元测试）+ 自动 MV3 离线与安全审计

## 核心特性

- **多协议 OTP 生成**：支持 TOTP / HOTP / Hex / HHex / Steam / Battle.net，严格遵循 RFC 4226 / RFC 6238。
- **纯离线零外部请求**：严格 CSP（`default-src 'none'`），零 `host_permissions`，无第三方网盘、无 OAuth、无统计上报。
- **Edge / 浏览器原生账户同步**：支持 `chrome.storage.sync` 与本地存储 `local` 一键安全迁移。
- **现代主密码加密（v4）**：`PBKDF2-SHA256`（600k）+ `AES-256-GCM` 认证加密与定时自动锁定（`alarms`），Fail-Closed 绝不静默降级明文。
- **丰富导入与备份**：支持网页框选扫码、本地二维码图片批量导入、Google Authenticator `otpauth-migration://` 导入、`otpauth://` 文本导入导出、兼容原版 Authenticator 明文 JSON 以及 Tiny2FA v4 加密 JSON 备份。
- **现代交互体验**：支持浅色 / 深色 / 跟随系统 / 紧凑模式、智能域名边界匹配（防钓鱼子串绕过）、一键复制与自动填充、置顶与排序。

## 本地开发与验证

```bash
npm install
npm run dev          # 启动 Edge 开发模式（HMR）
npm run verify       # 全量门禁：typecheck + biome + vitest + edge 构建 + 安全审计
npm run build:edge   # 输出 Edge MV3 生产包至 .output/edge-mv3
npm run zip:edge     # 生成 Edge 商店发布包
```

## 开源协议与致谢

本项目遵循 [MIT License](./LICENSE) 开源。灵感与多语言词条来源于上游开源项目 [Authenticator-Extension/Authenticator](https://github.com/Authenticator-Extension/Authenticator)（MIT）。
