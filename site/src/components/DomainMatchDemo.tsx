import { Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import {
  extractSiteContext,
  isAccountMatchedForSite,
} from "../../../src/core/domain";
import type { Locale } from "../i18n";

const PRESETS = [
  { label: "github.com", url: "https://github.com/login" },
  { label: "gist.github.com", url: "https://gist.github.com/" },
  { label: "evil-github.com", url: "https://evil-github.com/login" },
  { label: "github.com.evil.net", url: "https://github.com.evil.net/auth" },
] as const;

interface DomainMatchDemoProps {
  locale: Locale;
}

export function DomainMatchDemo({ locale }: DomainMatchDemoProps) {
  const isZh = locale === "zh";
  const [urlInput, setUrlInput] = useState("https://evil-github.com/login");
  const [issuerRule, setIssuerRule] = useState("GitHub::github.com");

  const result = useMemo(() => {
    const context = extractSiteContext(urlInput, "");
    const matched = isAccountMatchedForSite(context, { issuer: issuerRule });
    return { context, matched };
  }, [urlInput, issuerRule]);

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-6 dark:border-white/[0.08] dark:bg-zinc-900/60">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="code-font text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
            core/domain.ts
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
              result.matched
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "bg-rose-500/10 text-rose-700 dark:text-rose-400"
            }`}
          >
            {result.matched ? (
              <>
                <ShieldCheck className="h-3.5 w-3.5" />
                {isZh ? "Matched · 允许匹配" : "Matched · Allowed"}
              </>
            ) : (
              <>
                <ShieldAlert className="h-3.5 w-3.5" />
                {isZh ? "Blocked · 已拦截" : "Blocked · Mismatch"}
              </>
            )}
          </span>
        </div>

        <h3 className="mt-2 text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          {isZh ? "防钓鱼域名边界测试" : "Anti-Phishing Domain Matcher"}
        </h3>

        {/* Simulated Browser URL Bar */}
        <div className="mt-4 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex items-center gap-2 border-b border-zinc-200/70 px-3 py-2 dark:border-zinc-800/80">
            <Lock className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            <input
              type="text"
              aria-label={isZh ? "模拟访问网页 URL" : "Visited Page URL"}
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              className="code-font w-full bg-transparent text-xs text-zinc-800 outline-none dark:text-zinc-200"
            />
          </div>
          <div className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]">
            <span className="text-zinc-500 dark:text-zinc-400">
              {isZh ? "账户规则" : "Rule"}
            </span>
            <input
              type="text"
              aria-label={isZh ? "账户规则" : "Account rule"}
              value={issuerRule}
              onChange={(e) => setIssuerRule(e.target.value)}
              className="code-font w-44 rounded-md bg-white px-2 py-0.5 text-right text-[11px] text-zinc-700 ring-1 ring-zinc-200 outline-none focus:ring-sky-500 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-800"
            />
          </div>
        </div>

        {/* Preset Chips */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {PRESETS.map((preset) => (
            <button
              key={preset.url}
              type="button"
              onClick={() => setUrlInput(preset.url)}
              className={`code-font rounded-lg px-2.5 py-1 text-[11px] transition ${
                urlInput === preset.url
                  ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200/80 dark:bg-zinc-800/80 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-4 border-t border-zinc-100 pt-3 text-xs text-zinc-500 dark:border-zinc-800/80 dark:text-zinc-400">
        {isZh
          ? `宿主解析：${result.context.hostname ?? "无效 URL"} · 严格校验域名边界，拒绝子串欺骗。`
          : `Host: ${result.context.hostname ?? "Invalid URL"} · Enforces exact domain label boundaries.`}
      </p>
    </div>
  );
}
