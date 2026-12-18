import {
  Check,
  KeyRound,
  Lock,
  Pin,
  RefreshCw,
  Search,
  Unlock,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import iconUrl from "../../../public/images/icon128.png";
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
    issuer: "GitHub",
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
    issuer: "Cloudflare",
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

type DemoStyle = "light" | "dark" | "compact";

function formatOtpDisplay(code: string): string {
  if (/^\d{6}$/.test(code)) {
    return `${code.slice(0, 3)} ${code.slice(3)}`;
  }
  if (/^\d{8}$/.test(code)) {
    return `${code.slice(0, 4)} ${code.slice(4)}`;
  }
  return code;
}

interface LivePopupDemoProps {
  locale: Locale;
  pageDarkMode?: boolean;
}

export function LivePopupDemo({
  locale,
  pageDarkMode = false,
}: LivePopupDemoProps) {
  const isZh = locale === "zh";
  const [accounts, setAccounts] = useState<OtpAccount[]>(DEMO_ACCOUNTS);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [remaining, setRemaining] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [demoStyle, setDemoStyle] = useState<DemoStyle>(
    pageDarkMode ? "dark" : "light",
  );
  const [locked, setLocked] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [unlockError, setUnlockError] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    setDemoStyle((prev) => {
      if (prev === "compact") {
        return prev;
      }
      return pageDarkMode ? "dark" : "light";
    });
  }, [pageDarkMode]);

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

  const handleCopy = async (acc: OtpAccount) => {
    const code = codes[acc.id];
    if (!code || code === "INVALID") {
      return;
    }
    try {
      await navigator.clipboard?.writeText(code);
    } catch {
      // Clipboard may be restricted in non-HTTPS contexts
    }
    setToastMsg(
      isZh
        ? `已复制 ${acc.issuer} · ${code}`
        : `Copied ${acc.issuer} · ${code}`,
    );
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

  const isDark = demoStyle === "dark";
  const isCompact = demoStyle === "compact";

  return (
    <div className="relative mx-auto w-full max-w-[396px]">
      {/* Subtle ambient glow behind the extension stage */}
      <div className="pointer-events-none absolute -inset-6 -z-10 rounded-[36px] bg-gradient-to-tr from-sky-500/15 via-cyan-400/10 to-transparent blur-2xl dark:from-sky-500/20" />

      {/* Minimalist browser chrome bar + extension popup stage */}
      <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-zinc-100/90 p-2.5 shadow-[0_24px_64px_-16px_rgba(15,23,42,0.18)] backdrop-blur-md dark:border-white/[0.09] dark:bg-zinc-900/90 dark:shadow-[0_24px_64px_-16px_rgba(0,0,0,0.65)]">
        {/* Browser mini toolbar */}
        <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-300 dark:bg-zinc-700" />
          </div>

          {/* Demo style segmented switcher */}
          <div className="inline-flex rounded-lg bg-zinc-200/80 p-0.5 text-[11px] dark:bg-zinc-800/90">
            {(
              [
                { id: "light", label: isZh ? "浅色" : "Light" },
                { id: "dark", label: isZh ? "深色" : "Dark" },
                { id: "compact", label: isZh ? "紧凑" : "Compact" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setDemoStyle(mode.id)}
                className={`rounded-md px-2 py-0.5 font-medium transition ${
                  demoStyle === mode.id
                    ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-950 dark:text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {/* Active extension icon anchor */}
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-white ring-1 ring-sky-500/40 dark:bg-zinc-950">
            <img src={iconUrl} alt="Tiny2FA" className="h-4 w-4 rounded-xs" />
          </div>
        </div>

        {/* Actual Simulated MV3 Popup (isolated from page dark mode cascade) */}
        <div
          className={`relative overflow-hidden rounded-xl border transition-colors ${
            isDark
              ? "border-white/[0.08] bg-zinc-950 text-zinc-100"
              : "border-black/[0.07] bg-white text-zinc-900"
          }`}
        >
          {/* Popup header */}
          <div
            className={`flex items-center justify-between border-b px-3.5 py-2.5 ${
              isDark ? "border-zinc-800/80" : "border-zinc-100"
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
                isDark
                  ? "border-zinc-800 text-zinc-400 hover:border-sky-700 hover:text-sky-400"
                  : "border-zinc-200/80 text-zinc-600 hover:border-sky-300 hover:text-sky-600"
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
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/10 text-sky-500">
                <KeyRound className="h-5 w-5" />
              </div>
              <div className="text-center">
                <p className="text-sm font-semibold">
                  {isZh ? "保险库已锁定" : "Vault Locked"}
                </p>
                <p
                  className={`mt-1 text-xs ${
                    isDark ? "text-zinc-400" : "text-zinc-500"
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
                  isDark
                    ? "border-zinc-800 bg-zinc-900 text-zinc-100"
                    : "border-zinc-200 bg-zinc-50 text-zinc-900"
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
                    isDark
                      ? "bg-white text-zinc-900 hover:bg-zinc-200"
                      : "bg-zinc-900 text-white hover:bg-zinc-800"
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
                    isDark
                      ? "border-zinc-800 text-zinc-300 hover:bg-zinc-900"
                      : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"
                  }`}
                >
                  {isZh ? "填入" : "Fill"}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-2 p-2.5">
              {/* Search bar */}
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    isZh ? "搜索服务或账号..." : "Search issuer or account..."
                  }
                  className={`w-full rounded-lg border py-1.5 pr-3 pl-8 text-xs outline-none transition focus:border-sky-400 ${
                    isDark
                      ? "border-zinc-800 bg-zinc-900/70 text-zinc-100 focus:bg-zinc-900"
                      : "border-zinc-200/80 bg-zinc-50/70 text-zinc-800 focus:bg-white"
                  }`}
                />
              </div>

              {/* Accounts */}
              <div className="space-y-1.5">
                {visibleAccounts.map((acc) => {
                  const rawCode = codes[acc.id] ?? "••••••";
                  const rem = remaining[acc.id] ?? acc.period;
                  const counterBased = isCounterBased(acc.type);
                  const isExpiring = !counterBased && rem <= 5;
                  const progress = counterBased
                    ? 1
                    : Math.max(0, Math.min(1, rem / Math.max(1, acc.period)));
                  const radius = 8.5;
                  const circumference = 2 * Math.PI * radius;
                  const dashOffset = circumference * (1 - progress);

                  const cardSurface = acc.pinned
                    ? isDark
                      ? "border-sky-900/50 bg-sky-950/20 hover:border-sky-700/80"
                      : "border-sky-200/70 bg-sky-50/40 hover:border-sky-300/90"
                    : isDark
                      ? "border-zinc-800/80 bg-zinc-900/50 hover:border-sky-700/80"
                      : "border-zinc-200/70 bg-white hover:border-sky-300/90";

                  return (
                    <div
                      key={acc.id}
                      className={`group rounded-lg border transition ${cardSurface} ${
                        isCompact ? "px-2.5 py-1.5" : "px-3 py-2"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopy(acc)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            {acc.pinned ? (
                              <Pin className="h-3 w-3 shrink-0 text-sky-500" />
                            ) : null}
                            <span
                              className={`truncate text-xs font-semibold ${
                                isDark ? "text-zinc-100" : "text-zinc-900"
                              }`}
                            >
                              {acc.issuer}
                            </span>
                            <span
                              className={`text-[10px] font-medium uppercase ${
                                isDark ? "text-zinc-500" : "text-zinc-400"
                              }`}
                            >
                              {acc.type}
                            </span>
                          </div>
                          {!isCompact ? (
                            <p
                              className={`mt-0.5 truncate text-[11px] ${
                                isDark ? "text-zinc-400" : "text-zinc-500"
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
                            onClick={() => void handleCopy(acc)}
                            className={`code-font text-right font-semibold tracking-wider transition ${
                              isCompact ? "text-sm" : "text-[17px]"
                            } ${
                              isExpiring
                                ? isDark
                                  ? "text-rose-400"
                                  : "text-rose-500"
                                : isDark
                                  ? "text-sky-400 group-hover:text-sky-300"
                                  : "text-sky-600 group-hover:text-sky-500"
                            }`}
                          >
                            {formatOtpDisplay(rawCode)}
                          </button>

                          {counterBased ? (
                            <button
                              type="button"
                              onClick={() => handleNextHotp(acc.id)}
                              title={isZh ? "下一组 HOTP" : "Next HOTP"}
                              className={`flex h-5.5 w-5.5 items-center justify-center rounded-md border transition hover:border-sky-400 hover:text-sky-500 ${
                                isDark
                                  ? "border-zinc-700 text-zinc-400"
                                  : "border-zinc-200 text-zinc-500"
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
                                    isDark
                                      ? "stroke-zinc-800"
                                      : "stroke-zinc-200"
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
                                      : "stroke-sky-500 transition-all duration-300"
                                  }
                                />
                              </svg>
                              <span
                                className={`absolute text-[9px] font-medium ${
                                  isExpiring
                                    ? "text-rose-500"
                                    : isDark
                                      ? "text-zinc-400"
                                      : "text-zinc-500"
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

              {/* Subtle status line */}
              <div
                className={`flex items-center justify-between px-1 pt-0.5 text-[10px] ${
                  isDark ? "text-zinc-500" : "text-zinc-400"
                }`}
              >
                <span>
                  {isZh
                    ? "点击卡片复制 · 本地 Web Crypto 计算"
                    : "Click to copy · Local Web Crypto"}
                </span>
                <span className="code-font">0 req</span>
              </div>
            </div>
          )}

          {/* Toast */}
          {toastMsg ? (
            <div
              className={`animate-[var(--animate-toast-in)] absolute right-2.5 bottom-2.5 left-2.5 flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-white shadow-lg ${
                isDark ? "bg-zinc-800" : "bg-zinc-900"
              }`}
            >
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span className="truncate">{toastMsg}</span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
