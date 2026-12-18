export type Locale = "zh" | "en";

export const LINKS = {
  edgeStore:
    "https://microsoftedge.microsoft.com/addons/detail/tiny2fa-authenticator/jpcokajaijlillgnidchnfgmacailjem",
  githubRepo: "https://github.com/upowerman/tiny2FA",
  githubReleases: "https://github.com/upowerman/tiny2FA/releases/latest",
  wxtConfig: "https://github.com/upowerman/tiny2FA/blob/main/wxt.config.ts",
  auditScript:
    "https://github.com/upowerman/tiny2FA/blob/main/scripts/audit-bundle.mjs",
  agentsDoc: "https://github.com/upowerman/tiny2FA/blob/main/AGENTS.md",
} as const;

export interface Copy {
  nav: {
    features: string;
    security: string;
    install: string;
    privacy: string;
    installEdge: string;
  };
  hero: {
    badge: string;
    titleLine1: string;
    titleLine2: string;
    subtitle: string;
    primaryCta: string;
    secondaryCta: string;
    trustLine: string[];
  };
  pillars: {
    eyebrow: string;
    title: string;
    items: {
      title: string;
      desc: string;
    }[];
  };
  capabilities: {
    eyebrow: string;
    title: string;
    items: {
      label: string;
      detail: string;
    }[];
  };
  security: {
    eyebrow: string;
    title: string;
    subtitle: string;
    compareTitle: string;
    rows: {
      feature: string;
      tiny: string;
      legacy: string;
    }[];
    auditCta: string;
    archCta: string;
  };
  install: {
    eyebrow: string;
    title: string;
    subtitle: string;
    edgeTitle: string;
    edgeTag: string;
    edgeDesc: string;
    edgeAction: string;
    zipTitle: string;
    zipTag: string;
    zipDesc: string;
    zipSteps: string[];
    zipAction: string;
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
      security: "安全",
      install: "安装",
      privacy: "隐私",
      installEdge: "Edge 安装",
    },
    hero: {
      badge: "Manifest V3 · 纯离线 · 原生 Web Crypto",
      titleLine1: "把双重验证留在本地，",
      titleLine2: "轻得像浏览器本身。",
      subtitle:
        "零外部网络请求、无全站域名权限、不绑定第三方网盘。依托原生 crypto.subtle 加密与浏览器账号同步，安静守护每一次登录。",
      primaryCta: "添加到 Microsoft Edge",
      secondaryCta: "Chrome / Firefox 离线包",
      trustLine: [
        "0 外部请求",
        "600k PBKDF2 + AES-GCM",
        "~769 KB 极致轻量",
        "MIT 开源",
      ],
    },
    pillars: {
      eyebrow: "设计哲学",
      title: "少即是多，克制才有安全边界",
      items: [
        {
          title: "彻底离线，零追踪",
          desc: "不引入统计、遥测或第三方网盘 SDK，无 host_permissions，F12 Network 面板永远零请求。",
        },
        {
          title: "浏览器原生跨设备同步",
          desc: "在 local 与 sync 存储间一键切换。登录同一 Edge / Chrome 账号，即可安全完成换机同步。",
        },
        {
          title: "Fail-Closed 原生保险库",
          desc: "600,000 次 PBKDF2-SHA256 与 AES-256-GCM 认证加密；未解锁状态下拒绝一切明文降级写入。",
        },
      ],
    },
    capabilities: {
      eyebrow: "完整工作流",
      title: "日常高频场景，一步到位",
      items: [
        {
          label: "网页框选扫码",
          detail:
            "兼容 Radix / 原生 dialog 等复杂模态弹窗，拖拽即识别，不误关页面窗口。",
        },
        {
          label: "全通道迁移",
          detail:
            "支持 Google Authenticator 迁移码、标准 otpauth://、图片及 v4 加密 JSON。",
        },
        {
          label: "多协议支持",
          detail:
            "严格遵循 RFC 4226 / 6238，支持 TOTP、HOTP、Hex、Steam Guard 与 Battle.net。",
        },
        {
          label: "快捷高效",
          detail:
            "全局快捷键扫码 / 自动填码、置顶排序、浅色 / 深色 / 紧凑模式与三语界面。",
        },
      ],
    },
    security: {
      eyebrow: "可验证的安全",
      title: "防钓鱼边界，与透明的权限对比",
      subtitle:
        "左侧可在浏览器本地实时试玩域名防钓鱼引擎；右侧展示了 Tiny2FA 与传统扩展的架构差异。",
      compareTitle: "架构与权限对比",
      rows: [
        {
          feature: "网络行为",
          tiny: "0 外部网络请求，纯离线",
          legacy: "常含统计或云盘 OAuth",
        },
        {
          feature: "域名权限",
          tiny: "无 host_permissions，按需 activeTab",
          legacy: "常申请 <all_urls> 全站读写",
        },
        {
          feature: "密码学实现",
          tiny: "原生 crypto.subtle (600k + GCM)",
          legacy: "第三方 JS 加密库或低迭代",
        },
        {
          feature: "页面隔离",
          tiny: "不读写宿主存储，不覆写 onkeydown",
          legacy: "常驻注入页面，易冲突",
        },
        {
          feature: "CSP 策略",
          tiny: "禁用 unsafe-eval / wasm-unsafe-eval",
          legacy: "部分遗留方案需放宽 CSP",
        },
      ],
      auditCta: "查看 MV3 安全审计脚本",
      archCta: "阅读架构边界规范",
    },
    install: {
      eyebrow: "开始使用",
      title: "选择你的浏览器",
      subtitle:
        "官方商店支持自动更新，GitHub Releases 提供可验证的各平台构建包。",
      edgeTitle: "Microsoft Edge Add-ons",
      edgeTag: "推荐",
      edgeDesc: "从 Edge 官方扩展商店一键安装，后续版本自动更新。",
      edgeAction: "前往 Edge 商店",
      zipTitle: "Chrome / Edge / Firefox 离线包",
      zipTag: "GitHub Releases",
      zipDesc: "由 GitHub Actions 自动编译发布：",
      zipSteps: [
        "下载对应压缩包 tiny2fa-*-chrome.zip / edge.zip / firefox.zip",
        "解压后在扩展管理页开启「开发者模式」",
        "加载解压缩目录（Firefox 在 about:debugging 加载）",
      ],
      zipAction: "前往 Releases 下载",
    },
    privacy: {
      eyebrow: "隐私与权限声明",
      title: "数据只属于你",
      summary:
        "Tiny2FA 不收集、不上传、不出售任何密钥或浏览记录。开启同步时仅通过浏览器自带 sync 通道传输；若设置主密码，所有密钥均先在本地加密再写入存储。",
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
      tagline: "轻量、纯离线 MV3 双重验证扩展",
      license: "MIT License",
    },
  },
  en: {
    nav: {
      features: "Features",
      security: "Security",
      install: "Install",
      privacy: "Privacy",
      installEdge: "Get for Edge",
    },
    hero: {
      badge: "Manifest V3 · Strict Offline · Native Web Crypto",
      titleLine1: "Keep 2FA local,",
      titleLine2: "as light as your browser.",
      subtitle:
        "Zero external network calls, zero broad host permissions, and no third-party cloud drives. Powered by native crypto.subtle and browser-native sync.",
      primaryCta: "Add to Microsoft Edge",
      secondaryCta: "Chrome / Firefox Zip",
      trustLine: [
        "0 Network Requests",
        "600k PBKDF2 + AES-GCM",
        "~769 KB Total",
        "MIT Open Source",
      ],
    },
    pillars: {
      eyebrow: "Philosophy",
      title: "Restraint by design",
      items: [
        {
          title: "Strict Offline, Zero Telemetry",
          desc: "No analytics, no cloud drive SDKs, and no host_permissions. DevTools Network always stays at zero.",
        },
        {
          title: "Browser-Native Sync",
          desc: "Switch cleanly between local and sync storage. Sign in to Edge or Chrome to sync across devices.",
        },
        {
          title: "Fail-Closed Encryption",
          desc: "600,000-iteration PBKDF2-SHA256 + AES-256-GCM. Locked vaults strictly block plaintext writes.",
        },
      ],
    },
    capabilities: {
      eyebrow: "Workflow",
      title: "Built for everyday speed",
      items: [
        {
          label: "Region QR Capture",
          detail:
            "Drag-select QR codes even over complex Radix or native <dialog> modals without dismissing them.",
        },
        {
          label: "Full Migration",
          detail:
            "Import from Google Authenticator migration QR, otpauth:// lines, QR images, or v4 encrypted JSON.",
        },
        {
          label: "Multi-Protocol",
          detail:
            "Strict RFC 4226 / 6238 support for TOTP, HOTP, Hex, Steam Guard, and Battle.net.",
        },
        {
          label: "Refined UX",
          detail:
            "Global shortcuts, one-click copy & autofill, Light/Dark/Compact modes, and en/zh_CN/zh_TW.",
        },
      ],
    },
    security: {
      eyebrow: "Verifiable Security",
      title: "Anti-phishing matching & transparent boundaries",
      subtitle:
        "Test label-boundary domain matching live on the left, and compare architecture guarantees on the right.",
      compareTitle: "Architecture Comparison",
      rows: [
        {
          feature: "Network",
          tiny: "0 external requests, 100% offline",
          legacy: "Often embeds analytics or cloud OAuth",
        },
        {
          feature: "Permissions",
          tiny: "No host_permissions; on-demand activeTab",
          legacy: "Often requests <all_urls>",
        },
        {
          feature: "Crypto",
          tiny: "Native crypto.subtle (600k + GCM)",
          legacy: "Bundled JS crypto or weaker defaults",
        },
        {
          feature: "Isolation",
          tiny: "Never mutates host storage or onkeydown",
          legacy: "Persistent scripts across every tab",
        },
        {
          feature: "CSP",
          tiny: "No unsafe-eval / wasm-unsafe-eval",
          legacy: "Relaxed CSP in legacy WASM builds",
        },
      ],
      auditCta: "Inspect MV3 Audit Script",
      archCta: "Read Architecture Guide",
    },
    install: {
      eyebrow: "Get Started",
      title: "Available for Edge, Chrome & Firefox",
      subtitle:
        "Install from the official store for auto-updates or grab verified builds from GitHub Releases.",
      edgeTitle: "Microsoft Edge Add-ons",
      edgeTag: "Recommended",
      edgeDesc: "One-click installation with seamless automatic updates.",
      edgeAction: "Open Edge Add-ons",
      zipTitle: "Chrome / Edge / Firefox Archives",
      zipTag: "GitHub Releases",
      zipDesc: "Reproducible CI archives built via GitHub Actions:",
      zipSteps: [
        "Download tiny2fa-*-chrome.zip, edge.zip, or firefox.zip",
        "Unzip and enable Developer mode in chrome://extensions or edge://extensions",
        "Click Load unpacked (or load via about:debugging on Firefox)",
      ],
      zipAction: "Download from Releases",
    },
    privacy: {
      eyebrow: "Privacy Policy & Permissions",
      title: "Your secrets never leave your control",
      summary:
        "Tiny2FA never collects, transmits, or sells personal data or OTP secrets. Sync uses only your browser's built-in sync channel, and with a master password set, secrets are encrypted locally before storage.",
      perms: [
        {
          name: "activeTab",
          kind: "Required",
          reason:
            "Temporarily reads the active tab only when scan or autofill is triggered.",
        },
        {
          name: "scripting",
          kind: "Required",
          reason: "Injects one-shot QR overlay or autofill helper on demand.",
        },
        {
          name: "storage",
          kind: "Required",
          reason:
            "Saves encrypted accounts and settings in local or browser sync storage.",
        },
        {
          name: "alarms",
          kind: "Required",
          reason:
            "Clears the session key and locks the vault after idle timeout.",
        },
        {
          name: "clipboardWrite / contextMenus",
          kind: "Optional",
          reason:
            "Requested only for clipboard fallback or optional context menu autofill.",
        },
      ],
    },
    footer: {
      tagline: "Lightweight, strict-offline MV3 2FA extension",
      license: "MIT License",
    },
  },
};
