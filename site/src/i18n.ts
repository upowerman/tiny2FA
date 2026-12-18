export type Locale = "zh" | "en";

export const LINKS = {
  edgeStore:
    "https://microsoftedge.microsoft.com/addons/detail/tiny2fa-authenticator/jpcokajaijlillgnidchnfgmacailjem",
  githubRepo: "https://github.com/upowerman/tiny2FA",
  githubReleases: "https://github.com/upowerman/tiny2FA/releases/latest",
  githubChangelog: "https://github.com/upowerman/tiny2FA/releases",
  auditScript:
    "https://github.com/upowerman/tiny2FA/blob/main/scripts/audit-bundle.mjs",
} as const;

export interface Copy {
  nav: {
    features: string;
    install: string;
    privacy: string;
    changelog: string;
    installEdge: string;
  };
  hero: {
    eyebrow: string;
    titleLine1: string;
    titleLine2: string;
    subtitle: string;
    primaryCta: string;
    secondaryCta: string;
  };
  pillars: {
    title: string;
    desc: string;
    meta: string;
  }[];
  install: {
    eyebrow: string;
    title: string;
    edgeBadge: string;
    edgeTitle: string;
    edgeDesc: string;
    edgeAction: string;
    zipTitle: string;
    zipDesc: string;
    zipAction: string;
    changelogLink: string;
    auditLink: string;
    tabs: {
      id: "edge" | "chrome" | "firefox";
      label: string;
      cmd: string;
      file: string;
    }[];
  };
  privacy: {
    eyebrow: string;
    title: string;
    summary: string;
    perms: {
      name: string;
      kind: string;
      reason: string;
    }[];
  };
  footer: {
    tagline: string;
    license: string;
  };
}

export const COPY: Record<Locale, Copy> = {
  zh: {
    nav: {
      features: "特性",
      install: "安装",
      privacy: "隐私",
      changelog: "更新日志",
      installEdge: "Edge 安装",
    },
    hero: {
      eyebrow: "v2.1.5 · Manifest V3 · 100% 纯离线",
      titleLine1: "纯粹的离线 2FA，",
      titleLine2: "轻得像浏览器本身。",
      subtitle:
        "零外部网络请求、无全站域名权限、不绑定第三方网盘。依托原生 Web Crypto 加密与浏览器账号同步，安静守护每一次登录。",
      primaryCta: "添加到 Microsoft Edge",
      secondaryCta: "下载 Chrome / Firefox 包",
    },
    pillars: [
      {
        title: "彻底离线，零网络边界",
        desc: "不引入任何统计 SDK 或第三方网盘 OAuth，严禁 host_permissions 与 unsafe-eval，所有构建均通过自动化 MV3 安全审计。",
        meta: "0 外部请求 · ~769 KB",
      },
      {
        title: "原生加密与账号跨设备同步",
        desc: "600,000 次 PBKDF2-SHA256 与 AES-256-GCM Fail-Closed 保护；可在 local 与浏览器 sync 存储间一键迁移，支持 Google 迁移码。",
        meta: "crypto.subtle · Fail-Closed",
      },
      {
        title: "顺滑框选扫码与多协议兼容",
        desc: "按需注入扫码遮罩，穿透 Radix / 原生 dialog 复杂弹窗；支持 TOTP、HOTP、Steam Guard、Battle.net 与快捷键自动填码。",
        meta: "RFC 4226 / 6238 · 三语界面",
      },
    ],
    install: {
      eyebrow: "安装使用",
      title: "支持 Edge、Chrome 与 Firefox",
      edgeBadge: "推荐 · 自动更新",
      edgeTitle: "Microsoft Edge Add-ons",
      edgeDesc: "从 Edge 官方扩展商店一键安装，后续版本自动静默更新。",
      edgeAction: "前往 Edge 商店",
      zipTitle: "离线压缩包",
      zipDesc:
        "从 GitHub Releases 下载并解压，在扩展管理页开启开发者模式加载：",
      zipAction: "下载最新 .zip",
      changelogLink: "全部版本与更新日志",
      auditLink: "MV3 安全审计脚本",
      tabs: [
        {
          id: "edge",
          label: "Edge",
          cmd: "edge://extensions",
          file: "tiny2fa-2.1.5-edge.zip",
        },
        {
          id: "chrome",
          label: "Chrome",
          cmd: "chrome://extensions",
          file: "tiny2fa-2.1.5-chrome.zip",
        },
        {
          id: "firefox",
          label: "Firefox",
          cmd: "about:debugging#/runtime/this-firefox",
          file: "tiny2fa-2.1.5-firefox.zip",
        },
      ],
    },
    privacy: {
      eyebrow: "隐私政策与权限声明",
      title: "最小权限 · 数据只属于你",
      summary:
        "Tiny2FA 不收集、不上传、不出售任何密钥或浏览记录。开启同步时仅通过浏览器厂商自带 sync 通道传输；设置主密码后，密钥均先在本地加密再写入存储。",
      perms: [
        {
          name: "activeTab",
          kind: "必需",
          reason: "仅在点击扫码或自动填码时临时访问当前标签页。",
        },
        {
          name: "scripting",
          kind: "必需",
          reason: "按需注入一次性框选扫码或填码脚本，平时零驻留。",
        },
        {
          name: "storage",
          kind: "必需",
          reason: "保存本地或浏览器同步的加密账户与偏好设置。",
        },
        {
          name: "alarms",
          kind: "必需",
          reason: "空闲超时后自动清除会话密钥并锁定保险库。",
        },
        {
          name: "clipboardWrite / contextMenus",
          kind: "可选",
          reason: "仅在需要剪贴板兼容写入或右键填码菜单时申请。",
        },
      ],
    },
    footer: {
      tagline: "轻量、纯离线 MV3 双重验证浏览器扩展",
      license: "MIT License",
    },
  },
  en: {
    nav: {
      features: "Features",
      install: "Install",
      privacy: "Privacy",
      changelog: "Releases",
      installEdge: "Get for Edge",
    },
    hero: {
      eyebrow: "v2.1.5 · Manifest V3 · 100% Offline",
      titleLine1: "Strict-offline 2FA,",
      titleLine2: "as light as your browser.",
      subtitle:
        "Zero external network requests, zero host permissions, and no cloud drive OAuth. Native Web Crypto and browser-native sync protect every login.",
      primaryCta: "Add to Microsoft Edge",
      secondaryCta: "Download Chrome / Firefox Zip",
    },
    pillars: [
      {
        title: "Strict Offline, Zero Telemetry",
        desc: "No analytics SDKs, no cloud OAuth, no host_permissions, and no unsafe-eval. Every release passes an automated MV3 bundle audit.",
        meta: "0 Requests · ~769 KB",
      },
      {
        title: "Native Crypto & Browser Sync",
        desc: "600k-iteration PBKDF2-SHA256 + AES-256-GCM Fail-Closed vault. Switch cleanly between local and browser sync, with Google migration support.",
        meta: "crypto.subtle · Fail-Closed",
      },
      {
        title: "Region QR Scan & Multi-Protocol",
        desc: "On-demand QR capture works cleanly over modern Radix and native dialog modals, supporting TOTP, HOTP, Steam Guard, and Battle.net.",
        meta: "RFC 4226 / 6238 · 3 Locales",
      },
    ],
    install: {
      eyebrow: "Install",
      title: "For Edge, Chrome & Firefox",
      edgeBadge: "Recommended · Auto-update",
      edgeTitle: "Microsoft Edge Add-ons",
      edgeDesc:
        "One-click installation from the official store with automatic updates.",
      edgeAction: "Open Edge Add-ons",
      zipTitle: "Offline Archives",
      zipDesc: "Download from GitHub Releases, unzip, and load unpacked via:",
      zipAction: "Download Latest .zip",
      changelogLink: "All releases & changelog",
      auditLink: "MV3 Audit Script",
      tabs: [
        {
          id: "edge",
          label: "Edge",
          cmd: "edge://extensions",
          file: "tiny2fa-2.1.5-edge.zip",
        },
        {
          id: "chrome",
          label: "Chrome",
          cmd: "chrome://extensions",
          file: "tiny2fa-2.1.5-chrome.zip",
        },
        {
          id: "firefox",
          label: "Firefox",
          cmd: "about:debugging#/runtime/this-firefox",
          file: "tiny2fa-2.1.5-firefox.zip",
        },
      ],
    },
    privacy: {
      eyebrow: "Privacy Policy & Permissions",
      title: "Least Privilege · Yours Alone",
      summary:
        "Tiny2FA never collects, transmits, or sells personal data or OTP secrets. Sync uses only your browser vendor's built-in sync channel, and with a master password set, secrets are encrypted locally first.",
      perms: [
        {
          name: "activeTab",
          kind: "Required",
          reason: "Temporarily reads the active tab only on scan or autofill.",
        },
        {
          name: "scripting",
          kind: "Required",
          reason: "Injects one-shot capture or autofill helper on demand.",
        },
        {
          name: "storage",
          kind: "Required",
          reason: "Stores encrypted accounts and settings locally or in sync.",
        },
        {
          name: "alarms",
          kind: "Required",
          reason: "Clears session key and locks vault after idle timeout.",
        },
        {
          name: "clipboardWrite / contextMenus",
          kind: "Optional",
          reason:
            "Requested only for clipboard fallback or optional context menu.",
        },
      ],
    },
    footer: {
      tagline: "Lightweight, strict-offline MV3 2FA extension",
      license: "MIT License",
    },
  },
};
