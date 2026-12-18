import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CloudOff,
  Download,
  Github,
  Globe,
  Lock,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { useEffect, useState } from "react";
import iconUrl from "../../public/images/icon128.png";
import { DomainMatchDemo } from "./components/DomainMatchDemo";
import { LivePopupDemo } from "./components/LivePopupDemo";
import { COPY, LINKS, type Locale } from "./i18n";

function detectInitialLocale(): Locale {
  if (typeof navigator !== "undefined" && navigator.language.startsWith("zh")) {
    return "zh";
  }
  return "en";
}

const PILLAR_ICONS = [CloudOff, RefreshCw, Lock] as const;

export function App() {
  const [locale, setLocale] = useState<Locale>(detectInitialLocale);
  const [darkMode, setDarkMode] = useState(false);

  const copy = COPY[locale];

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
    document.title =
      locale === "zh"
        ? "Tiny2FA Authenticator — 轻量、纯离线 MV3 双重验证扩展"
        : "Tiny2FA Authenticator — Lightweight, Strict-Offline MV3 2FA";
  }, [locale]);

  return (
    <div className="min-h-screen bg-[#fafafa] text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100">
      {/* Minimalist Frosted Header */}
      <header className="sticky top-0 z-40 h-14 border-b border-black/[0.06] bg-[#fafafa]/80 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#09090b]/80">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <a href="#top" className="flex items-center gap-2.5">
            <img
              src={iconUrl}
              alt="Tiny2FA"
              className="h-7 w-7 rounded-lg shadow-xs"
            />
            <span className="text-[15px] font-semibold tracking-tight">
              Tiny2FA
            </span>
          </a>

          <nav className="hidden items-center gap-7 text-[13px] font-medium text-zinc-500 md:flex dark:text-zinc-400">
            <a
              href="#features"
              className="transition hover:text-zinc-900 dark:hover:text-white"
            >
              {copy.nav.features}
            </a>
            <a
              href="#security"
              className="transition hover:text-zinc-900 dark:hover:text-white"
            >
              {copy.nav.security}
            </a>
            <a
              href="#install"
              className="transition hover:text-zinc-900 dark:hover:text-white"
            >
              {copy.nav.install}
            </a>
            <a
              href="#privacy"
              className="transition hover:text-zinc-900 dark:hover:text-white"
            >
              {copy.nav.privacy}
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <a
              href={LINKS.githubRepo}
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <Github className="h-4 w-4" />
            </a>

            <button
              type="button"
              onClick={() => setLocale((l) => (l === "zh" ? "en" : "zh"))}
              aria-label="Toggle language"
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-zinc-600 transition hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{locale === "zh" ? "EN" : "中文"}</span>
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle color theme"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              {darkMode ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <a
              href={LINKS.edgeStore}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 rounded-full bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-800 sm:inline-flex dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              <span>{copy.nav.installEdge}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Stage with Subtle Dot Grid */}
        <section className="relative overflow-hidden border-b border-black/[0.06] dark:border-white/[0.07]">
          <div className="bg-subtle-grid pointer-events-none absolute inset-0 [mask-image:linear-gradient(to_bottom,black_55%,transparent)]" />

          <div className="relative mx-auto max-w-6xl px-5 pt-16 pb-20 sm:px-8 lg:pt-24 lg:pb-28">
            <div className="grid items-center gap-14 lg:grid-cols-12 lg:gap-10">
              <div className="lg:col-span-7">
                <div className="inline-flex items-center gap-2 rounded-full border border-black/[0.08] bg-white/90 px-3 py-1 text-xs font-medium text-zinc-600 shadow-2xs dark:border-white/[0.1] dark:bg-zinc-900/90 dark:text-zinc-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                  <span>{copy.hero.badge}</span>
                </div>

                <h1 className="mt-6 text-4xl font-semibold tracking-[-0.035em] text-zinc-950 sm:text-5xl lg:text-[54px] lg:leading-[1.08] dark:text-white">
                  <span className="block">{copy.hero.titleLine1}</span>
                  <span className="mt-1 block text-sky-600 dark:text-sky-400">
                    {copy.hero.titleLine2}
                  </span>
                </h1>

                <p className="mt-6 max-w-xl text-base leading-relaxed text-zinc-600 sm:text-[17px] dark:text-zinc-400">
                  {copy.hero.subtitle}
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <a
                    href={LINKS.edgeStore}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-full bg-zinc-950 px-6 py-3 text-sm font-medium text-white shadow-sm transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  >
                    <span>{copy.hero.primaryCta}</span>
                    <ArrowRight className="h-4 w-4" />
                  </a>

                  <a
                    href={LINKS.githubReleases}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-full border border-black/[0.1] bg-white px-5 py-3 text-sm font-medium text-zinc-700 transition hover:border-zinc-400 hover:text-zinc-950 dark:border-white/[0.12] dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:text-white"
                  >
                    <Download className="h-4 w-4 text-zinc-400" />
                    <span>{copy.hero.secondaryCta}</span>
                  </a>
                </div>

                {/* Quiet inline trust indicators instead of noisy KPI boxes */}
                <div className="mt-10 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {copy.hero.trustLine.map((item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1.5"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5">
                <LivePopupDemo locale={locale} pageDarkMode={darkMode} />
              </div>
            </div>
          </div>
        </section>

        {/* Philosophy: 3 Clean Editorial Columns (Zero Box Clutter) */}
        <section id="features" className="py-20 lg:py-24">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-widest text-sky-600 dark:text-sky-400">
                {copy.pillars.eyebrow}
              </p>
              <h2 className="mt-2.5 text-2xl font-semibold tracking-[-0.025em] sm:text-3xl">
                {copy.pillars.title}
              </h2>
            </div>

            <div className="mt-12 grid gap-10 md:grid-cols-3">
              {copy.pillars.items.map((item, idx) => {
                const Icon = PILLAR_ICONS[idx % PILLAR_ICONS.length] ?? Lock;
                return (
                  <div
                    key={item.title}
                    className="border-t border-black/[0.08] pt-6 dark:border-white/[0.09]"
                  >
                    <Icon className="h-5 w-5 text-zinc-900 dark:text-zinc-100" />
                    <h3 className="mt-4 text-base font-semibold tracking-tight">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                      {item.desc}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Subtle 2x2 Capabilities List */}
            <div className="mt-20 rounded-2xl border border-black/[0.07] bg-white p-6 sm:p-8 dark:border-white/[0.08] dark:bg-zinc-900/50">
              <div className="flex flex-col justify-between gap-2 border-b border-black/[0.06] pb-5 sm:flex-row sm:items-end dark:border-white/[0.07]">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                    {copy.capabilities.eyebrow}
                  </p>
                  <h3 className="mt-1.5 text-xl font-semibold tracking-tight">
                    {copy.capabilities.title}
                  </h3>
                </div>
              </div>

              <div className="mt-6 grid gap-x-10 gap-y-6 sm:grid-cols-2">
                {copy.capabilities.items.map((cap) => (
                  <div key={cap.label} className="flex items-start gap-3">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" />
                    <div>
                      <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {cap.label}
                      </h4>
                      <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                        {cap.detail}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Security & Interactive Lab */}
        <section
          id="security"
          className="border-t border-black/[0.06] py-20 lg:py-24 dark:border-white/[0.07]"
        >
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-widest text-sky-600 dark:text-sky-400">
                {copy.security.eyebrow}
              </p>
              <h2 className="mt-2.5 text-2xl font-semibold tracking-[-0.025em] sm:text-3xl">
                {copy.security.title}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-zinc-600 sm:text-base dark:text-zinc-400">
                {copy.security.subtitle}
              </p>
            </div>

            <div className="mt-12 grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <DomainMatchDemo locale={locale} />
              </div>

              <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-black/[0.08] bg-white lg:col-span-7 dark:border-white/[0.08] dark:bg-zinc-900/60">
                <div>
                  <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.07]">
                    <h3 className="text-sm font-semibold">
                      {copy.security.compareTitle}
                    </h3>
                    <div className="flex items-center gap-4 text-xs font-medium">
                      <a
                        href={LINKS.auditScript}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-sky-600 hover:underline dark:text-sky-400"
                      >
                        <span>{copy.security.auditCta}</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                      <a
                        href={LINKS.agentsDoc}
                        target="_blank"
                        rel="noreferrer"
                        className="hidden items-center gap-1 text-zinc-500 hover:text-zinc-900 sm:inline-flex dark:text-zinc-400 dark:hover:text-white"
                      >
                        <span>{copy.security.archCta}</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                    </div>
                  </div>

                  <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                    {copy.security.rows.map((row) => (
                      <div
                        key={row.feature}
                        className="grid gap-2 px-6 py-3.5 text-xs sm:grid-cols-12 sm:items-center sm:gap-4"
                      >
                        <div className="font-medium text-zinc-500 sm:col-span-2 dark:text-zinc-400">
                          {row.feature}
                        </div>
                        <div className="flex items-center gap-1.5 font-medium text-zinc-900 sm:col-span-6 dark:text-zinc-100">
                          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          <span>{row.tiny}</span>
                        </div>
                        <div className="text-zinc-400 sm:col-span-4 dark:text-zinc-500">
                          {row.legacy}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Installation */}
        <section
          id="install"
          className="border-t border-black/[0.06] py-20 lg:py-24 dark:border-white/[0.07]"
        >
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-widest text-sky-600 dark:text-sky-400">
                {copy.install.eyebrow}
              </p>
              <h2 className="mt-2.5 text-2xl font-semibold tracking-[-0.025em] sm:text-3xl">
                {copy.install.title}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-zinc-600 sm:text-base dark:text-zinc-400">
                {copy.install.subtitle}
              </p>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-2">
              <div className="flex flex-col justify-between rounded-2xl border border-sky-500/25 bg-white p-7 dark:border-sky-400/20 dark:bg-zinc-900/70">
                <div>
                  <span className="inline-block rounded-full bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                    {copy.install.edgeTag}
                  </span>
                  <h3 className="mt-4 text-lg font-semibold tracking-tight">
                    {copy.install.edgeTitle}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {copy.install.edgeDesc}
                  </p>
                </div>
                <div className="mt-8">
                  <a
                    href={LINKS.edgeStore}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-full bg-zinc-950 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  >
                    <span>{copy.install.edgeAction}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-7 dark:border-white/[0.08] dark:bg-zinc-900/50">
                <div>
                  <span className="inline-block rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                    {copy.install.zipTag}
                  </span>
                  <h3 className="mt-4 text-lg font-semibold tracking-tight">
                    {copy.install.zipTitle}
                  </h3>
                  <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                    {copy.install.zipDesc}
                  </p>
                  <ol className="mt-4 space-y-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {copy.install.zipSteps.map((step, i) => (
                      <li key={step} className="flex items-start gap-2.5">
                        <span className="code-font font-semibold text-zinc-400">
                          0{i + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="mt-8">
                  <a
                    href={LINKS.githubReleases}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-full border border-black/[0.1] px-5 py-2.5 text-xs font-semibold text-zinc-800 transition hover:border-zinc-400 dark:border-white/[0.12] dark:text-zinc-200 dark:hover:border-zinc-600"
                  >
                    <Download className="h-3.5 w-3.5 text-zinc-400" />
                    <span>{copy.install.zipAction}</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Minimalist Privacy & Permissions */}
        <section
          id="privacy"
          className="border-t border-black/[0.06] py-20 lg:py-24 dark:border-white/[0.07]"
        >
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="grid gap-12 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <p className="text-xs font-semibold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                  {copy.privacy.eyebrow}
                </p>
                <h2 className="mt-2.5 text-2xl font-semibold tracking-[-0.025em]">
                  {copy.privacy.title}
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {copy.privacy.summary}
                </p>
              </div>

              <div className="divide-y divide-black/[0.06] border-t border-black/[0.06] lg:col-span-7 dark:divide-white/[0.07] dark:border-white/[0.07]">
                {copy.privacy.perms.map((perm) => (
                  <div
                    key={perm.name}
                    className="flex flex-col justify-between gap-1.5 py-3.5 sm:flex-row sm:items-center sm:gap-6"
                  >
                    <div className="flex items-center gap-2.5 sm:w-64 sm:shrink-0">
                      <code className="code-font text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {perm.name}
                      </code>
                      <span className="shrink-0 whitespace-nowrap text-[11px] text-zinc-400 dark:text-zinc-500">
                        {perm.kind}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                      {perm.reason}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-black/[0.06] py-8 text-xs text-zinc-500 dark:border-white/[0.07] dark:text-zinc-400">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-5 sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-2.5">
            <img src={iconUrl} alt="Tiny2FA" className="h-5 w-5 rounded-md" />
            <span>
              <strong className="font-medium text-zinc-800 dark:text-zinc-200">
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
              className="transition hover:text-zinc-900 dark:hover:text-white"
            >
              GitHub
            </a>
            <a
              href={LINKS.githubReleases}
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-zinc-900 dark:hover:text-white"
            >
              Releases
            </a>
            <a
              href={LINKS.edgeStore}
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-zinc-900 dark:hover:text-white"
            >
              Edge Add-ons
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
