'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Globe,
  LineChart,
  Loader2,
  Palette,
  UserX,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import { LOCALE_OPTIONS } from '@/lib/i18n/types';
import { THEME_OPTIONS, type ThemeId } from '@/lib/theme';
import {
  resolveAuthErrorMessage,
  useAuth,
} from '@/lib/firebase/auth-context';

interface LoginViewProps {
  currentThemeId: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  onContinueLocal: () => void;
  onLoginSuccess: () => void;
}

export function LoginView({
  currentThemeId,
  onSelectTheme,
  onContinueLocal,
  onLoginSuccess,
}: LoginViewProps) {
  const { locale, setLocale, dict } = useI18n();
  const { authLoading, authErrorCode, signInWithGoogle, clearAuthError } =
    useAuth();

  const [isThemeOpen, setIsThemeOpen] = useState(false);
  const [isLangOpen, setIsLangOpen] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  const themeRef = useRef<HTMLDivElement>(null);
  const langRef = useRef<HTMLDivElement>(null);

  const currentTheme =
    THEME_OPTIONS.find((t) => t.id === currentThemeId) ?? THEME_OPTIONS[0];
  const currentLocaleOption =
    LOCALE_OPTIONS.find((opt) => opt.id === locale) ?? LOCALE_OPTIONS[0];

  const getThemeDropdownLabel = (opt: (typeof THEME_OPTIONS)[number]) =>
    opt.id === 'obsidian-gold'
      ? `${opt.label} ${dict.shell.themeDefaultSuffix}`
      : opt.label;

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (themeRef.current && !themeRef.current.contains(e.target as Node)) {
        setIsThemeOpen(false);
      }
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setIsLangOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsThemeOpen(false);
        setIsLangOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setShowSuccess(false);
    const ok = await signInWithGoogle();
    if (ok) {
      setShowSuccess(true);
      onLoginSuccess();
    }
  };

  const handleExitToLocal = () => {
    clearAuthError();
    onContinueLocal();
  };

  const errorMessage = resolveAuthErrorMessage(authErrorCode, dict.auth);

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[var(--thl-bg)] text-[var(--thl-text)]">
      {/* Left Column: Focused Auth Panel */}
      <div className="lg:col-span-6 flex flex-col justify-between p-4 sm:p-6 lg:p-8">
        {/* Top Bar: Brand + Language & Theme Switchers */}
        <header className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleExitToLocal}
            className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
            title={dict.shell.returnToHomeTitle}
          >
            <span className="w-8 h-8 lg:w-9 lg:h-9 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] flex items-center justify-center shrink-0">
              <LineChart className="w-4 h-4 lg:w-5 lg:h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <span className="font-display text-sm lg:text-base font-semibold block leading-tight text-[var(--thl-text)] truncate">
                Tibia HuntLab
              </span>
              <span className="text-xs text-[var(--thl-text-muted)] block leading-tight truncate">
                {dict.shell.tagline}
              </span>
            </div>
          </button>

          <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
            {/* Language Selector */}
            <div className="relative" ref={langRef}>
              <button
                type="button"
                aria-label={dict.shell.changeLanguage}
                aria-expanded={isLangOpen}
                onClick={() => {
                  setIsLangOpen((v) => !v);
                  setIsThemeOpen(false);
                }}
                className="inline-flex items-center justify-center gap-1.5 min-w-[44px] h-[44px] lg:min-h-[40px] lg:h-[40px] px-2.5 lg:px-3 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-[var(--thl-text)] hover:border-[var(--thl-accent)] transition-colors duration-100 cursor-pointer"
              >
                <Globe
                  className="w-4 h-4 text-[var(--thl-accent)]"
                  aria-hidden="true"
                />
                <span className="font-mono text-[11px] lg:text-xs font-medium">
                  {currentLocaleOption.shortLabel}
                </span>
                <ChevronDown
                  className="hidden lg:inline w-3.5 h-3.5"
                  aria-hidden="true"
                />
              </button>

              {isLangOpen && (
                <div className="absolute right-0 mt-1.5 w-44 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-1.5 z-40 shadow-lg">
                  {LOCALE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setLocale(opt.id);
                        setIsLangOpen(false);
                      }}
                      className={`w-full min-h-[40px] flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-[13px] cursor-pointer transition-colors ${
                        locale === opt.id
                          ? 'bg-[var(--thl-card-high)] text-[var(--thl-accent)] font-semibold'
                          : 'text-[var(--thl-text)] hover:bg-[var(--thl-card-high)]'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {locale === opt.id && (
                        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Theme Selector */}
            <div className="relative" ref={themeRef}>
              <button
                type="button"
                aria-label={dict.shell.changeTheme}
                aria-expanded={isThemeOpen}
                onClick={() => {
                  setIsThemeOpen((v) => !v);
                  setIsLangOpen(false);
                }}
                className="inline-flex items-center justify-center gap-2 w-[44px] h-[44px] lg:w-auto lg:h-[40px] lg:px-3.5 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-[var(--thl-text)] hover:border-[var(--thl-accent)] transition-colors duration-100 cursor-pointer"
              >
                <Palette
                  className="w-5 h-5 lg:w-4 lg:h-4 text-[var(--thl-accent)]"
                  aria-hidden="true"
                />
                <span className="hidden lg:inline text-xs font-medium whitespace-nowrap">
                  {currentTheme.label}
                </span>
                <ChevronDown
                  className="hidden lg:inline w-3.5 h-3.5"
                  aria-hidden="true"
                />
              </button>

              {isThemeOpen && (
                <div className="absolute right-0 mt-1.5 w-52 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-1.5 z-40 shadow-lg">
                  {THEME_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onSelectTheme(opt.id);
                        setIsThemeOpen(false);
                      }}
                      className={`w-full min-h-[40px] flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-[13px] cursor-pointer transition-colors ${
                        currentTheme.id === opt.id
                          ? 'bg-[var(--thl-card-high)] text-[var(--thl-accent)] font-semibold'
                          : 'text-[var(--thl-text)] hover:bg-[var(--thl-card-high)]'
                      }`}
                    >
                      <span>{getThemeDropdownLabel(opt)}</span>
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{
                          backgroundColor: opt.swatchColor,
                          border: opt.swatchBorder
                            ? `1px solid ${opt.swatchBorder}`
                            : undefined,
                        }}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Centered Auth Stack */}
        <main className="w-full max-w-md mx-auto my-auto py-5 lg:py-8 flex flex-col gap-4 lg:gap-6">
          {/* Mobile Compact Visual Banner */}
          <div className="lg:hidden relative h-44 rounded-xl overflow-hidden border border-[var(--thl-border)]">
            <Image
              src="/images/tactical-login-table.jpg"
              alt={dict.auth.artworkAlt}
              fill
              unoptimized
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0C0E14] via-[#0C0E14]/30 to-transparent" />
            <span className="absolute bottom-3 left-3 font-mono text-xs font-medium text-[#D4A24C]">
              {dict.auth.mobileBannerCaption}
            </span>
          </div>

          <div className="flex flex-col gap-1.5 lg:gap-2">
            <span className="hidden lg:block text-xs font-medium text-[var(--thl-accent)]">
              {dict.auth.kicker}
            </span>
            <h1 className="font-display text-[26px] leading-[32px] lg:text-[28px] lg:leading-[34px] font-bold tracking-tight text-[var(--thl-text)] text-balance">
              {dict.auth.headline}
            </h1>
            <p className="hidden lg:block text-sm text-[var(--thl-text-muted)] leading-relaxed text-pretty">
              {dict.auth.subtitleDesktop}
            </p>
            <p className="lg:hidden text-[13px] text-[var(--thl-text-muted)] leading-relaxed text-pretty">
              {dict.auth.subtitleMobile}
            </p>
          </div>

          {/* Google Sign-In Card */}
          <div className="p-4 lg:p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-3 lg:gap-4">
            <button
              type="button"
              disabled={authLoading}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[48px] px-4 rounded-lg bg-white text-[#111827] border border-[#D1D5DB] hover:bg-[#F3F4F6] flex items-center justify-center gap-2.5 text-sm font-medium transition-colors duration-100 cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed"
            >
              {authLoading ? (
                <Loader2
                  className="w-5 h-5 animate-spin text-[#4285F4]"
                  aria-hidden="true"
                />
              ) : (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
              )}
              <span>
                {authLoading
                  ? dict.auth.connectingGoogle
                  : dict.auth.continueWithGoogle}
              </span>
            </button>

            <div className="hidden lg:flex items-center gap-3">
              <span className="flex-1 h-px bg-[var(--thl-border)]" />
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                {dict.auth.orDivider}
              </span>
              <span className="flex-1 h-px bg-[var(--thl-border)]" />
            </div>

            <button
              type="button"
              onClick={handleExitToLocal}
              className="w-full min-h-[44px] px-4 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] text-[var(--thl-text)] hover:border-[var(--thl-accent)] flex items-center justify-center gap-2 text-[13px] lg:text-sm font-medium transition-colors duration-100 cursor-pointer"
            >
              <UserX className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{dict.auth.continueLocal}</span>
            </button>

            {showSuccess && (
              <p
                role="status"
                className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-[13px] text-emerald-700 dark:text-emerald-300 flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{dict.auth.loginSuccessMsg}</span>
              </p>
            )}

            {errorMessage && (
              <p
                role="alert"
                className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/35 text-[13px] text-rose-700 dark:text-rose-300 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{errorMessage}</span>
              </p>
            )}
          </div>

          <p className="hidden lg:block text-[13px] text-[var(--thl-text-muted)] leading-relaxed">
            {dict.auth.privacyNote}
          </p>
        </main>

        {/* Footer */}
        <footer className="pt-2">
          <div className="hidden lg:flex items-center justify-between text-xs font-medium text-[var(--thl-text-muted)]">
            <span>{dict.auth.desktopFooterLeft}</span>
            <span>{dict.auth.desktopFooterRight}</span>
          </div>
          <p className="lg:hidden text-center text-xs font-medium text-[var(--thl-text-muted)]">
            {dict.auth.mobileFooter}
          </p>
        </footer>
      </div>

      {/* Right Column: Atmospheric Tactical Visual (Desktop) */}
      <aside className="hidden lg:flex lg:col-span-6 relative overflow-hidden min-h-screen border-l border-[var(--thl-border)]">
        <Image
          src="/images/tactical-login-table.jpg"
          alt={dict.auth.artworkAlt}
          fill
          unoptimized
          className="object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0C0E14] via-[#0C0E14]/40 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-8 flex flex-col">
          <div className="p-6 rounded-xl bg-[#131620]/90 backdrop-blur-xs border border-[#1F2430] flex flex-col gap-1.5">
            <span className="font-mono text-xs font-medium text-[#D4A24C]">
              {dict.auth.overlayKicker}
            </span>
            <p className="text-base font-semibold text-[#F1F3F9]">
              {dict.auth.overlayTitle}
            </p>
            <p className="text-[13px] text-[#9CA3AF]">
              {dict.auth.overlayBody}
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}
