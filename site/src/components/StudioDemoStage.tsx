import {
  Check,
  KeyRound,
  Lock,
  Pin,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import iconUrl from "../../../public/images/icon128.png";
import {
  extractSiteContext,
  isAccountMatchedForSite,
} from "../../../src/core/domain";
import {
  generateOtpCode,
  getRemainingSeconds,
  isCounterBased,
} from "../../../src/core/otp";
import type { OtpAccount } from "../../../src/core/types";
import type { Locale } from "../i18n";

const DEMO_ACCOUNTS: OtpAccount[] = [
  {
    id: "demo-github",
    index: 0,
    issuer: "GitHub::github.com",
    account: "alice@tiny2fa.dev",
    secret: "JBSWY3DPEHPK3PXP",
    type: "totp",
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    counter: 0,
    pinned: true,
  },
  {
    id: "demo-cloudflare",
    index: 1,
    issuer: "Cloudflare::cloudflare.com",
    account: "ops@workers.dev",
    secret: "NB2W45DFOIZA",
    type: "totp",
    algorithm: "SHA256",
    digits: 6,
    period: 30,
    counter: 0,
    pinned: false,
  },
  {
    id: "demo-steam",
    index: 2,
    issuer: "Steam",
    account: "player_one",
    secret: "KRUGS4ZANFZSAYJA",
    type: "steam",
    algorithm: "SHA1",
    digits: 5,
    period: 30,
    counter: 0,
    pinned: false,
  },
  {
    id: "demo-office",
    index: 3,
    issuer: "Office VPN",
    account: "corp-hotp",
    secret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
    type: "hotp",
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    counter: 0,
    pinned: false,
  },
];

const SITE_PRESETS = [
  { label: "github.com", url: "https://github.com/sessions/two-factor" },
  { label: "gist.github.com", url: "https://gist.github.com/login" },
  { label: "evil-github.com", url: "https://evil-github.com/login" },
] as const;

type PopupTheme = "light" | "dark" | "compact";

function formatOtpDisplay(code: string): string {
  if (/^\d{6}$/.test(code)) {
    return `${code.slice(0, 3)} ${code.slice(3)}`;
  }
  if (/^\d{8}$/.test(code)) {
    return `${code.slice(0, 4)} ${code.slice(4)}`;
  }
  return code;
}

function getDisplayIssuer(issuer: string): string {
  return issuer.split("::")[0] ?? issuer;
}

interface StudioDemoStageProps {
  locale: Locale;
}

export function StudioDemoStage({ locale }: StudioDemoStageProps) {
  const isZh = locale === "zh";
  const [accounts, setAccounts] = useState<OtpAccount[]>(DEMO_ACCOUNTS);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [remaining, setRemaining] = useState<Record<string, number>>({});
  const [activeUrl, setActiveUrl] = useState<string>(SITE_PRESETS[0].url);
  const [filledCode, setFilledCode] = useState("");
  const [filledSuccess, setFilledSuccess] = useState(false);
  const [search, setSearch] = useState("");
  const [popupTheme, setPopupTheme] = useState<PopupTheme>("light");
  const [locked, setLocked] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [unlockError, setUnlockError] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const siteContext = useMemo(
    () => extractSiteContext(activeUrl, ""),
    [activeUrl],
  );

  const githubMatched = useMemo(
    () =>
      isAccountMatchedForSite(siteContext, { issuer: "GitHub::github.com" }),
    [siteContext],
  );

  const refreshAll = useCallback(async () => {
    const nowMs = Date.now();
    const nextCodes: Record<string, string> = {};
    const nextRemaining: Record<string, number> = {};

    await Promise.all(
      accounts.map(async (acc) => {
        try {
          nextCodes[acc.id] = await generateOtpCode({
            type: acc.type,
            secret: acc.secret,
            counter: acc.counter,
            period: acc.period,
            digits: acc.digits,
            algorithm: acc.algorithm,
            nowMs,
          });
        } catch {
          nextCodes[acc.id] = "INVALID";
        }
        nextRemaining[acc.id] = isCounterBased(acc.type)
          ? acc.period
          : getRemainingSeconds(acc.period, nowMs);
      }),
    );

    setCodes(nextCodes);
    setRemaining(nextRemaining);
  }, [accounts]);

  useEffect(() => {
    void refreshAll();
    const timer = window.setInterval(() => {
      void refreshAll();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [refreshAll]);

  useEffect(() => {
    if (!toastMsg) {
      return;
    }
    const timer = window.setTimeout(() => setToastMsg(null), 1800);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  const visibleAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      return accounts;
    }
    return accounts.filter(
      (a) =>
        a.issuer.toLowerCase().includes(q) ||
        a.account.toLowerCase().includes(q),
    );
  }, [accounts, search]);

  const handleCardClick = async (acc: OtpAccount) => {
    const code = codes[acc.id];
    if (!code || code === "INVALID") {
      return;
    }
    try {
      await navigator.clipboard?.writeText(code);
    } catch {
      // Ignore clipboard restriction
    }

    const name = getDisplayIssuer(acc.issuer);
    const matched = isAccountMatchedForSite(siteContext, acc);
    if (matched) {
      setFilledCode(code);
      setFilledSuccess(true);
      window.setTimeout(() => setFilledSuccess(false), 1600);
      setToastMsg(
        isZh
          ? `已复制并自动填充 ${name} · ${code}`
          : `Copied & autofilled ${name}`,
      );
    } else {
      setToastMsg(
        isZh ? `已复制 ${name} · ${code}` : `Copied ${name} · ${code}`,
      );
    }
  };

  const handleNextHotp = (accId: string) => {
    setAccounts((prev) =>
      prev.map((a) => (a.id === accId ? { ...a, counter: a.counter + 1 } : a)),
    );
  };

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordInput.trim() === "tiny2fa") {
      setLocked(false);
      setUnlockError(false);
      setPasswordInput("");
      return;
    }
    setUnlockError(true);
  };

  const isPopupDark = popupTheme === "dark";
  const isCompact = popupTheme === "compact";

  return (
    <div className="mx-auto mt-12 max-w-5xl rounded-[28px] border border-black/[0.06] bg-[#f5f6f8] p-3 shadow-[0_24px_60px_-28px_rgba(11,19,36,0.12)] sm:p-5">
      {/* Simulated Browser Window */}
      <div className="overflow-hidden rounded-[20px] border border-black/[0.06] bg-white shadow-xs">
        {/* Browser Chrome Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-[#fafbfc] px-4 py-2.5">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300/90" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300/90" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300/90" />
          </div>

          {/* Interactive Browser Address Bar (Anti-Phishing Demo built right in!) */}
          <div className="flex min-w-0 flex-1 items-center justify-center gap-2 sm:max-w-md">
            <div className="flex w-full items-center gap-2 rounded-full border border-slate-200/80 bg-white px-3 py-1 text-xs">
              {githubMatched ? (
                <Lock className="h-3 w-3 shrink-0 text-emerald-500" />
              ) : (
                <ShieldAlert className="h-3 w-3 shrink-0 text-rose-500" />
              )}
              <span className="code-font truncate text-slate-700">
                {activeUrl}
              </span>
            </div>
          </div>

          {/* Toolbar Extension Icon Anchor */}
          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-1 rounded-full bg-slate-100 p-0.5 text-[11px] sm:inline-flex">
              {(
                [
                  { id: "light", label: isZh ? "浅色" : "Light" },
                  { id: "dark", label: isZh ? "深色" : "Dark" },
                  { id: "compact", label: isZh ? "紧凑" : "Compact" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPopupTheme(m.id)}
                  className={`rounded-full px-2 py-0.5 font-medium transition ${
                    popupTheme === m.id
                      ? "bg-white text-[#0b1324] shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 ring-1 ring-sky-500/30">
              <img
                src={iconUrl}
                alt="Tiny2FA"
                className="h-4.5 w-4.5 rounded-xs"
              />
            </div>
          </div>
        </div>

        {/* Browser Viewport Split: Left Mock Login Page + Right Floating Tiny2FA Popup */}
        <div className="grid items-center gap-6 bg-gradient-to-b from-white to-[#fafbfd] p-5 sm:p-8 lg:grid-cols-12 lg:gap-8">
          {/* Left: Simulated Host Webpage 2FA Prompt */}
          <div className="lg:col-span-6">
            <div className="mx-auto max-w-sm">
              {/* Site Preset Switcher */}
              <div className="mb-5 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] font-medium text-slate-400">
                  {isZh ? "切换网址测试防钓鱼：" : "Switch URL:"}
                </span>
                {SITE_PRESETS.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => {
                      setActiveUrl(preset.url);
                      setFilledCode("");
                      setFilledSuccess(false);
                    }}
                    className={`code-font rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                      activeUrl === preset.url
                        ? preset.label.includes("evil")
                          ? "bg-rose-50 text-rose-600 ring-1 ring-rose-200"
                          : "bg-[#0b1324] text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200/80"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Clean Login Card */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#0b1324]">
                    {isZh ? "双重身份验证" : "Two-factor authentication"}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      githubMatched
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-rose-50 text-rose-600"
                    }`}
                  >
                    {githubMatched ? (
                      <>
                        <ShieldCheck className="h-3 w-3" />
                        {isZh ? "域名已匹配" : "Domain matched"}
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="h-3 w-3" />
                        {isZh ? "仿冒域名已拦截" : "Phishing blocked"}
                      </>
                    )}
                  </span>
                </div>

                <p className="mt-1.5 text-xs text-slate-500">
                  {githubMatched
                    ? isZh
                      ? "点击右侧 GitHub 验证码卡片，即可一键复制并自动填入下方输入框。"
                      : "Click the GitHub card on the right to copy & autofill below."
                    : isZh
                      ? `当前宿主 ${siteContext.hostname ?? ""} 不符合 GitHub::github.com 边界规则，拒绝自动填充。`
                      : `Host ${siteContext.hostname ?? ""} does not match GitHub::github.com — autofill blocked.`}
                </p>

                <div className="mt-4">
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-500">
                      {isZh ? "6 位验证码" : "6-digit authentication code"}
                    </span>
                    <input
                      type="text"
                      readOnly
                      value={filledCode ? formatOtpDisplay(filledCode) : ""}
                      placeholder="• • •  • • •"
                      className={`code-font mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-center text-lg font-semibold tracking-widest outline-none transition ${
                        filledSuccess
                          ? "border-emerald-400 bg-emerald-50/40 text-emerald-700"
                          : "border-slate-200 bg-slate-50/70 text-[#0b1324]"
                      }`}
                    />
                  </label>
                </div>

                <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    {filledSuccess
                      ? isZh
                        ? "✓ 已通过按需脚本自动填充"
                        : "✓ Autofilled on demand"
                      : isZh
                        ? "本地 crypto.subtle 实时计算"
                        : "Computed locally via crypto.subtle"}
                  </span>
                  <span className="code-font">0 req</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Anchored Tiny2FA Extension Popup */}
          <div className="lg:col-span-6">
            <div className="mx-auto w-full max-w-[360px]">
              <div
                className={`relative overflow-hidden rounded-2xl border shadow-[0_20px_50px_-15px_rgba(11,19,36,0.18)] transition-colors ${
                  isPopupDark
                    ? "border-slate-800 bg-[#0b1220] text-slate-100"
                    : "border-slate-200/90 bg-white text-[#0b1324]"
                }`}
              >
                {/* Popup header */}
                <div
                  className={`flex items-center justify-between border-b px-3.5 py-2.5 ${
                    isPopupDark ? "border-white/[0.07]" : "border-slate-100"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <img
                      src={iconUrl}
                      alt="Tiny2FA"
                      className="h-4.5 w-4.5 rounded-md"
                    />
                    <span className="text-[13px] font-semibold tracking-tight">
                      Tiny2FA
                    </span>
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setLocked((v) => !v);
                      setUnlockError(false);
                    }}
                    title={isZh ? "测试锁库 / 解锁" : "Toggle Vault Lock"}
                    className={`inline-flex h-6.5 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition ${
                      isPopupDark
                        ? "border-white/10 text-slate-300 hover:border-sky-400/50 hover:text-sky-300"
                        : "border-slate-200 text-slate-600 hover:border-sky-300 hover:text-sky-600"
                    }`}
                  >
                    {locked ? (
                      <>
                        <Unlock className="h-3 w-3" />
                        <span>{isZh ? "已锁" : "Locked"}</span>
                      </>
                    ) : (
                      <>
                        <Lock className="h-3 w-3" />
                        <span>{isZh ? "锁库" : "Lock"}</span>
                      </>
                    )}
                  </button>
                </div>

                {locked ? (
                  <form onSubmit={handleUnlock} className="space-y-3 px-4 py-8">
                    <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600">
                      <KeyRound className="h-5 w-5" />
                    </div>
                    <div className="text-center">
                      <p className="text-sm font-semibold">
                        {isZh ? "保险库已锁定" : "Vault Locked"}
                      </p>
                      <p
                        className={`mt-1 text-xs ${
                          isPopupDark ? "text-slate-400" : "text-slate-500"
                        }`}
                      >
                        {isZh
                          ? "演示密码：tiny2fa（Fail-Closed）"
                          : "Demo password: tiny2fa (Fail-Closed)"}
                      </p>
                    </div>
                    <input
                      type="password"
                      value={passwordInput}
                      onChange={(e) => {
                        setPasswordInput(e.target.value);
                        setUnlockError(false);
                      }}
                      placeholder={isZh ? "输入 tiny2fa" : "Enter tiny2fa"}
                      className={`w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-sky-500 ${
                        isPopupDark
                          ? "border-slate-700 bg-slate-900 text-slate-100"
                          : "border-slate-200 bg-slate-50 text-slate-900"
                      }`}
                    />
                    {unlockError ? (
                      <p className="text-xs text-rose-500">
                        {isZh
                          ? "密码错误，请输入 tiny2fa"
                          : "Incorrect password. Try tiny2fa"}
                      </p>
                    ) : null}
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className={`flex-1 rounded-lg py-2 text-xs font-semibold transition ${
                          isPopupDark
                            ? "bg-sky-500 text-slate-950 hover:bg-sky-400"
                            : "bg-[#0b1324] text-white hover:bg-slate-800"
                        }`}
                      >
                        {isZh ? "解锁" : "Unlock"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPasswordInput("tiny2fa");
                          setLocked(false);
                          setUnlockError(false);
                        }}
                        className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                          isPopupDark
                            ? "border-slate-700 text-slate-300 hover:bg-slate-800"
                            : "border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {isZh ? "填入" : "Fill"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-2 p-2.5">
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={
                          isZh
                            ? "搜索服务或账号..."
                            : "Search issuer or account..."
                        }
                        className={`w-full rounded-lg border py-1.5 pr-3 pl-8 text-xs outline-none transition focus:border-sky-400 ${
                          isPopupDark
                            ? "border-white/[0.08] bg-white/[0.04] text-slate-100 placeholder:text-slate-500"
                            : "border-slate-200/80 bg-slate-50/70 text-slate-800 focus:bg-white"
                        }`}
                      />
                    </div>

                    <div className="space-y-1.5">
                      {visibleAccounts.map((acc) => {
                        const rawCode = codes[acc.id] ?? "••••••";
                        const rem = remaining[acc.id] ?? acc.period;
                        const counterBased = isCounterBased(acc.type);
                        const isExpiring = !counterBased && rem <= 5;
                        const matched = isAccountMatchedForSite(
                          siteContext,
                          acc,
                        );
                        const progress = counterBased
                          ? 1
                          : Math.max(
                              0,
                              Math.min(1, rem / Math.max(1, acc.period)),
                            );
                        const radius = 8.5;
                        const circumference = 2 * Math.PI * radius;
                        const dashOffset = circumference * (1 - progress);

                        const cardSurface = matched
                          ? isPopupDark
                            ? "border-sky-400/35 bg-sky-500/10"
                            : "border-sky-300/80 bg-sky-50/60"
                          : isPopupDark
                            ? "border-white/[0.07] bg-white/[0.03] hover:border-sky-400/30"
                            : "border-slate-200/75 bg-white hover:border-sky-300";

                        return (
                          <div
                            key={acc.id}
                            className={`group rounded-xl border transition ${cardSurface} ${
                              isCompact ? "px-2.5 py-1.5" : "px-3 py-2"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => void handleCardClick(acc)}
                                className="min-w-0 flex-1 text-left"
                              >
                                <div className="flex items-center gap-1.5">
                                  {acc.pinned ? (
                                    <Pin className="h-3 w-3 shrink-0 text-sky-500" />
                                  ) : null}
                                  <span
                                    className={`truncate text-xs font-semibold ${
                                      isPopupDark
                                        ? "text-slate-100"
                                        : "text-[#0b1324]"
                                    }`}
                                  >
                                    {getDisplayIssuer(acc.issuer)}
                                  </span>
                                  {matched ? (
                                    <span className="rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-sky-600 dark:text-sky-300">
                                      {isZh ? "当前页" : "Match"}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-medium uppercase text-slate-400">
                                      {acc.type}
                                    </span>
                                  )}
                                </div>
                                {!isCompact ? (
                                  <p
                                    className={`mt-0.5 truncate text-[11px] ${
                                      isPopupDark
                                        ? "text-slate-400"
                                        : "text-slate-500"
                                    }`}
                                  >
                                    {acc.account}
                                    {counterBased ? ` · #${acc.counter}` : ""}
                                  </p>
                                ) : null}
                              </button>

                              <div className="flex items-center gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => void handleCardClick(acc)}
                                  className={`code-font text-right font-semibold tracking-wider transition ${
                                    isCompact ? "text-sm" : "text-[17px]"
                                  } ${
                                    isExpiring
                                      ? "text-rose-500"
                                      : isPopupDark
                                        ? "text-sky-300"
                                        : "text-[#0284c7]"
                                  }`}
                                >
                                  {formatOtpDisplay(rawCode)}
                                </button>

                                {counterBased ? (
                                  <button
                                    type="button"
                                    onClick={() => handleNextHotp(acc.id)}
                                    title={isZh ? "下一组 HOTP" : "Next HOTP"}
                                    className={`flex h-5.5 w-5.5 items-center justify-center rounded-md border transition hover:border-sky-400 hover:text-sky-600 ${
                                      isPopupDark
                                        ? "border-slate-700 text-slate-400"
                                        : "border-slate-200 text-slate-500"
                                    }`}
                                  >
                                    <RefreshCw className="h-3 w-3" />
                                  </button>
                                ) : (
                                  <div className="relative flex h-5.5 w-5.5 items-center justify-center">
                                    <svg
                                      className="-rotate-90 h-5.5 w-5.5"
                                      viewBox="0 0 22 22"
                                      aria-hidden="true"
                                    >
                                      <circle
                                        cx="11"
                                        cy="11"
                                        r={radius}
                                        fill="none"
                                        strokeWidth="2"
                                        className={
                                          isPopupDark
                                            ? "stroke-slate-800"
                                            : "stroke-slate-200"
                                        }
                                      />
                                      <circle
                                        cx="11"
                                        cy="11"
                                        r={radius}
                                        fill="none"
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeDasharray={circumference}
                                        strokeDashoffset={dashOffset}
                                        className={
                                          isExpiring
                                            ? "stroke-rose-500 transition-all duration-300"
                                            : "stroke-[#0284c7] transition-all duration-300"
                                        }
                                      />
                                    </svg>
                                    <span
                                      className={`absolute text-[9px] font-medium ${
                                        isExpiring
                                          ? "text-rose-500"
                                          : isPopupDark
                                            ? "text-slate-400"
                                            : "text-slate-500"
                                      }`}
                                    >
                                      {rem}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {toastMsg ? (
                  <div className="animate-[var(--animate-toast-in)] absolute right-2.5 bottom-2.5 left-2.5 flex items-center gap-2 rounded-xl bg-[#0b1324] px-3 py-2 text-xs font-medium text-white shadow-lg">
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <span className="truncate">{toastMsg}</span>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
