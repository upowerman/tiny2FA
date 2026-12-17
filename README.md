# Tiny2FA

Tiny2FA 是一个轻量、纯离线运行的 Microsoft Edge 2FA 双重验证浏览器扩展，基于开源项目 [Authenticator-Extension/Authenticator](https://github.com/Authenticator-Extension/Authenticator)（MIT 协议）进行精简改造与二次开发。

## 核心特性

- **保留原版顺手体验**：支持 TOTP / HOTP / Steam / Battle.net 验证码生成、一键复制、网页扫码（`activeTab` + `scripting`）、手动添加、`otpauth://` 与 Google Authenticator 迁移二维码导入。
- **纯离线零外部请求**：彻底移除 Google Drive / Dropbox / OneDrive 第三方网盘备份、OAuth2 授权与 Google 时间同步请求，收紧 `content_security_policy`，不发起任何外部网络请求。
- **Edge 原生账户同步**：默认开启 `chrome.storage.sync`，登录同一 Microsoft Edge 账户（开启扩展同步）即可自动同步加密后的 2FA 数据。
- **主密码加密与自动锁定**：支持 Argon2 + AES 本地主密码加密及定时自动锁定（`alarms`）。
- **本地备份导入导出**：100% 兼容原版 `Authenticator: 2FA Client` v8.0.1 导出的明文与加密 JSON / `otpauth://` 备份文件，并修复了开启主密码加密（`EncOTPStorage`）时导出非加密备份条目可能不完整的问题。

## 构建方法

```bash
npm install
npm run edge
```

构建产物位于 `./edge/` 目录，也可运行 `npm run prod` 生成完整生产产物至 `./release/`。

## 开源协议与致谢

本项目遵循 [MIT License](./LICENSE) 开源，完整保留原作者版权声明。

- 上游项目：[Authenticator-Extension/Authenticator](https://github.com/Authenticator-Extension/Authenticator)（Copyright (c) 2017 Authenticator Extension）
