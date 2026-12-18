import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CloudOff,
  Copy,
  Download,
  Github,
  Globe,
  Lock,
  QrCode,
} from "lucide-react";
import { useEffect, useState } from "react";
import iconUrl from "../../public/images/icon128.png";
import { StudioDemoStage } from "./components/StudioDemoStage";
import { COPY, LINKS, type Locale } from "./i18n";

function detectInitialLocale(): Locale {
  if (typeof navigator !== "undefined" && navigator.language.startsWith("zh")) {
    return "zh";
  }
  return "en";
}

type BrowserTab = "edge" | "chrome" | "firefox";
const PILLAR_ICONS = [CloudOff, Lock, QrCode] as const;

export function App() {
  const [locale, setLocale] = useState<Locale>(detectInitialLocale);
  const [browserTab, setBrowserTab] = useState<BrowserTab>("edge");
  const [copiedCmd, setCopiedCmd] = useState(false);

  const copy = COPY[locale];
  const activeTab =
    copy.install.tabs.find((t) => t.id === browserTab) ?? copy.install.tabs[0];

  useEffect(() => {
    document.documentElement.classList.remove("dark");
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
    document.title =
      locale === "zh"
        ? "Tiny2FA Authenticator — 纯粹的离线 MV3 双重验证扩展"
        : "Tiny2FA Authenticator — Strict-Offline MV3 2FA Extension";
  }, [locale]);

  const handleCopyCmd = async (cmd: string) => {
    try {
      await navigator.clipboard?.writeText(cmd);
    } catch {
      // Ignore clipboard restriction
    }
    setCopiedCmd(true);
    window.setTimeout(() => setCopiedCmd(false), 1600);
  };

  return (
    <div className="min-h-screen bg-white text-[#0b1324]">
      {/* Minimal Crisp White Header */}
      <header className="sticky top-0 z-40 h-15 border-b border-black/[0.06] bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-full max-w-5xl items-center justify-between gap-4 px-5 sm:px-8">
          <a href="#top" className="flex items-center gap-2.5">
            <img
              src={iconUrl}
              alt="Tiny2FA"
              className="h-7 w-7 rounded-lg shadow-2xs"
            />
            <span className="text-[15px] font-semibold tracking-tight">
              Tiny2FA
            </span>
          </a>

          <nav className="hidden items-center gap-7 text-[13px] font-medium text-slate-500 md:flex">
            <a href="#features" className="transition hover:text-[#0b1324]">
              {copy.nav.features}
            </a>
            <a href="#install" className="transition hover:text-[#0b1324]">
              {copy.nav.install}
            </a>
            <a href="#privacy" className="transition hover:text-[#0b1324]">
              {copy.nav.privacy}
            </a>
            <a
              href={LINKS.githubChangelog}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 transition hover:text-[#0b1324]"
            >
              <span>{copy.nav.changelog}</span>
              <ArrowUpRight className="h-3 w-3 opacity-60" />
            </a>
          </nav>

          <div className="flex items-center gap-1.5">
            <a
              href={LINKS.githubRepo}
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-[#0b1324]"
            >
              <Github className="h-4 w-4" />
            </a>

            <button
              type="button"
              onClick={() => setLocale((l) => (l === "zh" ? "en" : "zh"))}
              aria-label="Toggle language"
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-[#0b1324]"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{locale === "zh" ? "EN" : "中文"}</span>
            </button>

            <a
              href={LINKS.edgeStore}
              target="_blank"
              rel="noreferrer"
              className="ml-1 hidden items-center gap-1 rounded-full bg-[#0b1324] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 sm:inline-flex"
            >
              <span>{copy.nav.installEdge}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-5xl px-5 sm:px-8">
        {/* Screen 1: Centered Apple-style Studio Hero + Unified Interactive Stage */}
        <section className="pt-16 pb-20 lg:pt-22 lg:pb-24">
          <div className="mx-auto max-w-2xl text-center">
            <a
              href={LINKS.githubReleases}
              target="_blank"
              rel="noreferrer"
              className="code-font inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-[#f5f6f8] px-3.5 py-1 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:text-[#0b1324]"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#0284c7]" />
              <span>{copy.hero.eyebrow}</span>
            </a>

            <h1 className="mt-6 text-4xl font-semibold tracking-[-0.035em] text-[#0b1324] sm:text-5xl lg:text-[56px] lg:leading-[1.08]">
              <span className="block">{copy.hero.titleLine1}</span>
              <span className="mt-1 block text-[#0284c7]">
                {copy.hero.titleLine2}
              </span>
            </h1>

            <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-[#5a6577] sm:text-[17px]">
              {copy.hero.subtitle}
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <a
                href={LINKS.edgeStore}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-[#0b1324] px-6 py-3 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800"
              >
                <span>{copy.hero.primaryCta}</span>
                <ArrowRight className="h-4 w-4" />
              </a>

              <a
                href="#install"
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:text-[#0b1324]"
              >
                <Download className="h-4 w-4 text-slate-400" />
                <span>{copy.hero.secondaryCta}</span>
              </a>
            </div>
          </div>

          {/* Centered Unified Browser + Extension Interactive Stage */}
          <StudioDemoStage locale={locale} />
        </section>

        {/* Screen 2: Three Borderless Editorial Pillars */}
        <section
          id="features"
          className="border-t border-black/[0.06] py-18 lg:py-22"
        >
          <div className="grid gap-10 md:grid-cols-3 md:gap-8">
            {copy.pillars.map((pillar, idx) => {
              const Icon = PILLAR_ICONS[idx % PILLAR_ICONS.length] ?? Lock;
              return (
                <div
                  key={pillar.title}
                  className="flex flex-col justify-between"
                >
                  <div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f5f6f8] text-[#0b1324]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h2 className="mt-5 text-base font-semibold tracking-tight text-[#0b1324]">
                      {pillar.title}
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-[#5a6577]">
                      {pillar.desc}
                    </p>
                  </div>
                  <p className="code-font mt-5 text-xs font-medium text-[#0284c7]">
                    {pillar.meta}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Screen 3: Clean 2-Column Install + Privacy Closing Band */}
        <section
          id="install"
          className="border-t border-black/[0.06] py-18 lg:py-22"
        >
          <div className="grid gap-12 lg:grid-cols-12">
            {/* Left: Install */}
            <div className="space-y-5 lg:col-span-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#0284c7]">
                  {copy.install.eyebrow}
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-[-0.025em] text-[#0b1324]">
                  {copy.install.title}
                </h2>
              </div>

              {/* Edge Store primary card */}
              <div className="rounded-2xl border border-black/[0.06] bg-[#f5f6f8] p-6">
                <span className="inline-block rounded-full bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0284c7]">
                  {copy.install.edgeBadge}
                </span>
                <h3 className="mt-3 text-lg font-semibold text-[#0b1324]">
                  {copy.install.edgeTitle}
                </h3>
                <p className="mt-1.5 text-sm text-[#5a6577]">
                  {copy.install.edgeDesc}
                </p>
                <div className="mt-5">
                  <a
                    href={LINKS.edgeStore}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-full bg-[#0b1324] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                  >
                    <span>{copy.install.edgeAction}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>

              {/* Offline Zip card */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#0b1324]">
                    {copy.install.zipTitle}
                  </h3>
                  <div className="inline-flex rounded-full bg-[#f5f6f8] p-0.5 text-[11px]">
                    {copy.install.tabs.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setBrowserTab(tab.id)}
                        className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                          browserTab === tab.id
                            ? "bg-white text-[#0b1324] shadow-2xs"
                            : "text-slate-500 hover:text-[#0b1324]"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <p className="mt-2 text-xs text-[#5a6577]">
                  {copy.install.zipDesc}
                </p>

                {activeTab ? (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-[#f5f6f8] px-3.5 py-2.5">
                    <div className="min-w-0">
                      <code className="code-font block truncate text-xs font-medium text-[#0b1324]">
                        {activeTab.cmd}
                      </code>
                      <span className="code-font text-[10px] text-slate-400">
                        {activeTab.file}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyCmd(activeTab.cmd)}
                      aria-label="Copy extension page URL"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-[#0b1324]"
                    >
                      {copiedCmd ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                ) : null}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <a
                    href={LINKS.githubReleases}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-[#0284c7] hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{copy.install.zipAction}</span>
                  </a>
                  <div className="flex items-center gap-4 text-slate-500">
                    <a
                      href={LINKS.auditScript}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-[#0b1324]"
                    >
                      {copy.install.auditLink} ↗
                    </a>
                    <a
                      href={LINKS.githubChangelog}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-[#0b1324]"
                    >
                      {copy.install.changelogLink} ↗
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Privacy & Minimal Permissions (#privacy) */}
            <div id="privacy" className="lg:col-span-6">
              <p className="text-xs font-semibold uppercase tracking-widest text-emerald-600">
                {copy.privacy.eyebrow}
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.025em] text-[#0b1324]">
                {copy.privacy.title}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#5a6577]">
                {copy.privacy.summary}
              </p>

              <div className="mt-6 divide-y divide-black/[0.06] border-t border-black/[0.06]">
                {copy.privacy.perms.map((perm) => (
                  <div
                    key={perm.name}
                    className="flex flex-col justify-between gap-1 py-3.5 sm:flex-row sm:items-center sm:gap-4"
                  >
                    <div className="flex items-center gap-2 sm:w-56 sm:shrink-0">
                      <code className="code-font text-xs font-semibold text-[#0b1324]">
                        {perm.name}
                      </code>
                      <span className="shrink-0 whitespace-nowrap text-[11px] text-slate-400">
                        {perm.kind}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#5a6577]">
                      {perm.reason}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Single-Line Footer */}
      <footer className="border-t border-black/[0.06] py-7 text-xs text-slate-500">
        <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-3 px-5 sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-2">
            <img
              src={iconUrl}
              alt="Tiny2FA"
              className="h-4.5 w-4.5 rounded-sm"
            />
            <span>
              <strong className="font-medium text-[#0b1324]">
                Tiny2FA Authenticator
              </strong>{" "}
              · {copy.footer.tagline}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <span>{copy.footer.license}</span>
            <a
              href={LINKS.githubRepo}
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-[#0b1324]"
            >
              GitHub
            </a>
            <a
              href={LINKS.githubChangelog}
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-[#0b1324]"
            >
              Releases
            </a>
            <a
              href={LINKS.edgeStore}
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-[#0b1324]"
            >
              Edge Add-ons
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
