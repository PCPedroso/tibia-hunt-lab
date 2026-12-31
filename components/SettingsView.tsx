'use client';

import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Cloud,
  Copy,
  Database,
  FolderOpen,
  Palette,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { EquipmentSpriteImage } from '@/components/EquipmentSpriteImage';
import { PotionVialThumb } from '@/components/PotionVialThumb';
import { SubscriptionHistoryCard } from '@/components/SubscriptionHistoryCard';
import { formatExpirationDate } from '@/lib/billing';
import { useImportFolders } from '@/hooks/useImportFolders';
import { useUserSettings } from '@/hooks/useUserSettings';
import { useOptionalAuth } from '@/lib/firebase/auth-context';
import {
  clearUserFolderHandles,
  getDirectoryPickerSupport,
  getRubinOtDefaultFolder,
  pickDirectoryHandleNative,
  type ImportFolderKind,
} from '@/lib/importFolders';
import { getEquipmentItem } from '@/lib/equipment';
import type {
  KnightMeleeClass,
  PaladinWeaponClass,
  PlaystyleMode,
  UpgradeFocus,
} from '@/lib/equipment-recommender';
import { useI18n } from '@/lib/i18n/context';
import { LOCALE_OPTIONS, type LocaleId } from '@/lib/i18n/types';
import type { SubscriptionPlan } from '@/lib/plans';
import { SERVER_PRESETS, type ServerPresetId, THEME_OPTIONS, type ThemeId } from '@/lib/theme';
import { formatReportTitleFromSession } from '@/lib/realReports';
import {
  type LocalCacheTarget,
  type ReportTitleTimeRef,
  canSyncUserSettingsToCloud,
  clearSelectiveLocalCache,
  formatGoldByPreference,
  getLocalCacheDiagnostics,
} from '@/lib/userSettings';
import type { WorkspaceSection } from '@/components/DecisionHub';

export interface SettingsUiPrefs {
  theme: ThemeId;
  serverPreset: ServerPresetId;
  animatedCover: boolean;
  sidebarCollapsed: boolean;
}

interface SettingsViewProps {
  uiPrefs: SettingsUiPrefs;
  onUpdateUiPrefs: (patch: Partial<SettingsUiPrefs>) => void;
  onSelectServer: (serverPreset: ServerPresetId) => void;
  onChangeLocale: (locale: LocaleId) => void;
  plan: SubscriptionPlan;
  isSignedIn: boolean;
  onOpenPlans: () => void;
  onNavigate?: (section: WorkspaceSection) => void;
  onRefreshPlan?: () => Promise<void> | void;
}

export function SettingsView({
  uiPrefs,
  onUpdateUiPrefs,
  onSelectServer,
  onChangeLocale,
  plan,
  isSignedIn,
  onOpenPlans,
  onNavigate,
  onRefreshPlan,
}: SettingsViewProps) {
  const { locale, dict, formatMsg } = useI18n();
  const s = dict.settings;
  const authCtx = useOptionalAuth();
  const { uid, settings, updateSettings, resetSettings } = useUserSettings();
  const { handles, setDefaultFolder, clearDefaultFolder } = useImportFolders();
  const [cacheRevision, setCacheRevision] = useState(0);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [folderDrafts, setFolderDrafts] = useState<{
    images?: string;
    huntSession?: string;
  }>({});
  const imageFolderDraft = folderDrafts.images ?? settings.defaultImageImportFolder;
  const huntFolderDraft = folderDrafts.huntSession ?? settings.defaultHuntSessionImportFolder;
  const setImageFolderDraft = (value: string) =>
    setFolderDrafts((prev) => ({ ...prev, images: value }));
  const setHuntFolderDraft = (value: string) =>
    setFolderDrafts((prev) => ({ ...prev, huntSession: value }));
  const clearFolderDraftOverride = (kind: ImportFolderKind) =>
    setFolderDrafts((prev) => ({ ...prev, [kind]: undefined }));
  const imageDirInputRef = useRef<HTMLInputElement>(null);
  const huntDirInputRef = useRef<HTMLInputElement>(null);

  const pickerSupport = useMemo(() => getDirectoryPickerSupport(), []);
  const userScopeLabel = authCtx?.user?.email || dict.plans.badgeVisitor;

  const previewHelmet = useMemo(
    () => getEquipmentItem('helmet', 'falcon_coif') ?? null,
    [],
  );

  const diagnostics = useMemo(() => {
    void cacheRevision;
    return getLocalCacheDiagnostics();
  }, [cacheRevision]);

  const isProEligible = canSyncUserSettingsToCloud(plan.tier);

  const currentPlanLabel =
    !isSignedIn || plan.tier === 'visitor'
      ? dict.plans.badgeVisitor
      : plan.tier === 'pro'
        ? dict.plans.badgePro
        : plan.tier === 'elite'
          ? dict.plans.badgeElite
          : dict.plans.badgeFree;

  const showToast = (msg: string) => {
    setFeedbackMessage(msg);
  };

  const handleSaveFolderPath = async (
    kind: ImportFolderKind,
    nextPath: string,
    handle?: FileSystemDirectoryHandle | null,
  ) => {
    setFolderError(null);
    const res = await setDefaultFolder(kind, nextPath, handle);
    if (!res.ok) {
      setFolderError(s.folderCollisionError);
      clearFolderDraftOverride(kind);
      return;
    }
    clearFolderDraftOverride(kind);
    showToast(nextPath.trim() ? s.folderSavedToast : s.folderClearedToast);
  };

  const handlePickFolderSetting = async (kind: ImportFolderKind) => {
    setFolderError(null);
    const picked = await pickDirectoryHandleNative(kind);
    if (picked.status === 'picked') {
      await handleSaveFolderPath(kind, picked.folderName, picked.handle);
      return;
    }
    if (picked.status === 'blocked') {
      const ref = kind === 'images' ? imageDirInputRef.current : huntDirInputRef.current;
      ref?.click();
    }
  };

  const handleFallbackDirectorySelected = async (
    kind: ImportFolderKind,
    fileList: FileList | null,
  ) => {
    if (!fileList || fileList.length === 0) return;
    const first = fileList[0] as File & { webkitRelativePath?: string };
    const rel = first.webkitRelativePath ?? '';
    const folderName = rel.split('/')[0]?.trim();
    if (!folderName) return;
    await handleSaveFolderPath(kind, folderName, null);
  };

  const handleCopyFolderPath = async (pathValue: string) => {
    if (!pathValue.trim()) return;
    try {
      await navigator.clipboard?.writeText(pathValue.trim());
      showToast(s.copiedPathToast);
    } catch {
      // Ignore clipboard permission errors in headless/restricted contexts
    }
  };

  const handleClearCacheTarget = (target: LocalCacheTarget) => {
    clearSelectiveLocalCache(target);
    setCacheRevision((v) => v + 1);
    showToast(s.cacheClearedNote);
  };

  const handleResetSettings = () => {
    resetSettings();
    setFolderDrafts({});
    setFolderError(null);
    void clearUserFolderHandles(uid);
    showToast(s.resetDefaultsDone);
  };

  const getServerLabel = (id: ServerPresetId) => {
    if (id === 'global') return dict.shell.serverGlobal;
    if (id === 'rubinot') return dict.shell.serverRubinot;
    return dict.shell.serverCustom;
  };

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[var(--thl-border)] pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--thl-text)]">
            {s.title}
          </h1>
          <p className="text-sm text-[var(--thl-text-muted)] mt-1 max-w-2xl">
            {s.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 text-xs font-mono text-[var(--thl-text-muted)]">
          <Database className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
          <span>{s.savedLocalBadge}</span>
          <span aria-hidden="true">·</span>
          <span className="text-[var(--thl-accent)] font-semibold">{currentPlanLabel}</span>
        </div>
      </div>

      {/* Pro+ Cloud Persistence Notice */}
      <section
        aria-label={s.cloudNoticeTitle}
        className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[var(--thl-accent-soft)] border border-[var(--thl-accent)]/30 text-[var(--thl-accent)] flex items-center justify-center shrink-0 mt-0.5">
            <Cloud className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--thl-text)]">
                {s.cloudNoticeTitle}
              </h2>
              <span className="text-[11px] font-mono font-semibold text-[var(--thl-accent)]">
                {currentPlanLabel}
              </span>
              {isSignedIn && plan.expiresAtMs && (
                <span className="text-[11px] font-mono text-[var(--thl-text-muted)]">
                  ·{' '}
                  {formatMsg(s.planValidUntilLabel, {
                    date: formatExpirationDate(plan.expiresAtMs, locale),
                  })}
                </span>
              )}
              {!isProEligible && (
                <span className="text-[11px] font-mono font-semibold text-[var(--thl-text-muted)]">
                  · {s.cloudBadgeProRequired}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed max-w-3xl">
              {isProEligible ? s.cloudNoticeProActive : s.cloudNoticeBody}
            </p>
            <p className="text-[11px] text-[var(--thl-text-muted)]/90">
              {s.cloudNoticeFreeKeepNote}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenPlans}
          className="min-h-[40px] px-4 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-semibold text-[var(--thl-text)] transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start lg:self-center"
        >
          {s.managePlansBtn}
        </button>
      </section>

      {isSignedIn && (
        <SubscriptionHistoryCard
          onRefreshPlan={onRefreshPlan}
          planTier={plan.tier}
          planExpiresAtMs={plan.expiresAtMs ?? null}
        />
      )}

      {feedbackMessage && (
        <div
          role="status"
          className="rounded-lg bg-[var(--thl-accent-soft)] border border-[var(--thl-accent)]/40 px-4 py-2.5 text-xs font-medium text-[var(--thl-accent)] flex items-center justify-between gap-3"
        >
          <span className="inline-flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{feedbackMessage}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            className="text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer text-xs"
          >
            {dict.common.close}
          </button>
        </div>
      )}

      {/* Section 1: Items, Sprites & Appearance */}
      <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 flex flex-col gap-5">
        <div className="flex items-start gap-3 border-b border-[var(--thl-border)] pb-4">
          <Palette className="w-5 h-5 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--thl-text)]">
              {s.sectionAppearanceTitle}
            </h2>
            <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
              {s.sectionAppearanceSub}
            </p>
          </div>
        </div>

        {/* Item Sprite Style Selector with Side-by-Side Live Preview */}
        <div className="flex flex-col gap-3">
          <div>
            <span className="text-sm font-medium text-[var(--thl-text)] block">
              {s.spriteStyleLabel}
            </span>
            <span className="text-xs text-[var(--thl-text-muted)] block mt-0.5">
              {s.spriteStyleHint}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label={s.spriteStyleLabel}
            className="grid grid-cols-1 md:grid-cols-2 gap-3"
          >
            {/* Option A: App Custom Artwork */}
            <button
              type="button"
              role="radio"
              aria-checked={settings.itemSpriteStyle === 'custom'}
              onClick={() => updateSettings({ itemSpriteStyle: 'custom' })}
              className={`rounded-xl border p-4 text-left transition-colors cursor-pointer flex flex-col gap-3 ${
                settings.itemSpriteStyle === 'custom'
                  ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)]'
                  : 'bg-[var(--thl-bg)] border-[var(--thl-border)] hover:border-[var(--thl-accent)]/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--thl-text)] inline-flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
                  <span>{s.spriteCustomLabel}</span>
                </span>
                {settings.itemSpriteStyle === 'custom' && (
                  <Check className="w-4 h-4 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="relative w-12 h-12 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-card)] overflow-hidden shrink-0">
                  <EquipmentSpriteImage
                    item={previewHelmet}
                    slot="helmet"
                    sizes="48px"
                    spriteStyleOverride="custom"
                  />
                </div>
                <PotionVialThumb
                  potionId="ultimate-mana-potion"
                  category="mana"
                  name="Ultimate Mana Potion"
                  size="lg"
                  spriteStyleOverride="custom"
                />
                <span className="text-xs text-[var(--thl-text-muted)] leading-snug">
                  {s.spriteCustomDesc}
                </span>
              </div>
            </button>

            {/* Option B: Standard TibiaWiki Sprites */}
            <button
              type="button"
              role="radio"
              aria-checked={settings.itemSpriteStyle === 'tibia'}
              onClick={() => updateSettings({ itemSpriteStyle: 'tibia' })}
              className={`rounded-xl border p-4 text-left transition-colors cursor-pointer flex flex-col gap-3 ${
                settings.itemSpriteStyle === 'tibia'
                  ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)]'
                  : 'bg-[var(--thl-bg)] border-[var(--thl-border)] hover:border-[var(--thl-accent)]/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--thl-text)] inline-flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
                  <span>{s.spriteTibiaLabel}</span>
                </span>
                {settings.itemSpriteStyle === 'tibia' && (
                  <Check className="w-4 h-4 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="relative w-12 h-12 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-card)] overflow-hidden shrink-0">
                  <EquipmentSpriteImage
                    item={previewHelmet}
                    slot="helmet"
                    sizes="48px"
                    spriteStyleOverride="tibia"
                  />
                </div>
                <PotionVialThumb
                  potionId="ultimate-mana-potion"
                  category="mana"
                  name="Ultimate Mana Potion"
                  size="lg"
                  spriteStyleOverride="tibia"
                />
                <span className="text-xs text-[var(--thl-text-muted)] leading-snug">
                  {s.spriteTibiaDesc}
                </span>
              </div>
            </button>
          </div>

          <p className="text-xs text-[var(--thl-text-muted)]">
            {s.spritePaperdollNote}
          </p>
        </div>

        {/* Gold Display Format + Theme + Language + UI Toggles */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[var(--thl-border)]">
          {/* Gold Format */}
          <div className="flex flex-col gap-2">
            <div>
              <span className="text-sm font-medium text-[var(--thl-text)] block">
                {s.goldFormatLabel}
              </span>
              <span className="text-xs text-[var(--thl-text-muted)] block">
                {s.goldFormatHint}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={settings.goldFormat === 'compact'}
                onClick={() => updateSettings({ goldFormat: 'compact' })}
                className={`min-h-[42px] px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                  settings.goldFormat === 'compact'
                    ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)] font-semibold'
                    : 'bg-[var(--thl-bg)] text-[var(--thl-text)] border-[var(--thl-border)] hover:border-[var(--thl-accent)]'
                }`}
              >
                {s.goldCompactLabel}
              </button>
              <button
                type="button"
                aria-pressed={settings.goldFormat === 'exact'}
                onClick={() => updateSettings({ goldFormat: 'exact' })}
                className={`min-h-[42px] px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                  settings.goldFormat === 'exact'
                    ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)] font-semibold'
                    : 'bg-[var(--thl-bg)] text-[var(--thl-text)] border-[var(--thl-border)] hover:border-[var(--thl-accent)]'
                }`}
              >
                {s.goldExactLabel}
              </button>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[var(--thl-text-muted)]">
              Preview: {formatGoldByPreference(125400, settings.goldFormat, locale)}
            </span>
          </div>

          {/* Appearance Theme */}
          <div className="flex flex-col gap-2">
            <label htmlFor="settings-theme-select" className="text-sm font-medium text-[var(--thl-text)]">
              {s.themeLabel}
            </label>
            <select
              id="settings-theme-select"
              value={uiPrefs.theme}
              onChange={(e) => onUpdateUiPrefs({ theme: e.target.value as ThemeId })}
              className="min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] cursor-pointer"
            >
              {THEME_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <span className="text-xs text-[var(--thl-text-muted)]">{s.themeHint}</span>
          </div>

          {/* Language */}
          <div className="flex flex-col gap-2">
            <label htmlFor="settings-locale-select" className="text-sm font-medium text-[var(--thl-text)]">
              {s.languageLabel}
            </label>
            <select
              id="settings-locale-select"
              value={locale}
              onChange={(e) => onChangeLocale(e.target.value as LocaleId)}
              className="min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] cursor-pointer"
            >
              {LOCALE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <span className="text-xs text-[var(--thl-text-muted)]">{s.languageHint}</span>
          </div>

          {/* Sidebar Preference Toggle */}
          <div className="flex flex-col gap-2.5 justify-center">
            <label className="flex items-center justify-between gap-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] px-3.5 py-2.5 cursor-pointer">
              <div className="min-w-0">
                <span className="text-xs font-medium text-[var(--thl-text)] block">
                  {s.sidebarCollapsedLabel}
                </span>
                <span className="text-[11px] text-[var(--thl-text-muted)] block">
                  {s.sidebarCollapsedHint}
                </span>
              </div>
              <input
                type="checkbox"
                checked={uiPrefs.sidebarCollapsed}
                onChange={(e) => onUpdateUiPrefs({ sidebarCollapsed: e.target.checked })}
                className="w-4 h-4 accent-[var(--thl-accent)] cursor-pointer shrink-0"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Section 2: Server & Calculator Defaults */}
      <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 flex flex-col gap-5">
        <div className="flex items-start gap-3 border-b border-[var(--thl-border)] pb-4">
          <SlidersHorizontal className="w-5 h-5 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--thl-text)]">
              {s.sectionCalculatorsTitle}
            </h2>
            <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
              {s.sectionCalculatorsSub}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Active Server */}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-[var(--thl-text)]">
              {s.serverPresetLabel}
            </span>
            <div className="grid grid-cols-3 gap-2">
              {SERVER_PRESETS.map((srv) => {
                const active = uiPrefs.serverPreset === srv.id;
                return (
                  <button
                    key={srv.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectServer(srv.id)}
                    className={`min-h-[40px] px-2.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors whitespace-nowrap truncate ${
                      active
                        ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)] font-semibold'
                        : 'bg-[var(--thl-bg)] text-[var(--thl-text)] border-[var(--thl-border)] hover:border-[var(--thl-accent)]'
                    }`}
                  >
                    {getServerLabel(srv.id)}
                  </button>
                );
              })}
            </div>
            <span className="text-xs text-[var(--thl-text-muted)]">{s.serverPresetHint}</span>
          </div>

          {/* Supply Price Source */}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-[var(--thl-text)]">
              {s.supplyPriceSourceLabel}
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={settings.defaultSupplyPriceSource === 'npc'}
                onClick={() => updateSettings({ defaultSupplyPriceSource: 'npc' })}
                className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                  settings.defaultSupplyPriceSource === 'npc'
                    ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)] font-semibold'
                    : 'bg-[var(--thl-bg)] text-[var(--thl-text)] border-[var(--thl-border)] hover:border-[var(--thl-accent)]'
                }`}
              >
                {s.supplySourceNpc}
              </button>
              <button
                type="button"
                aria-pressed={settings.defaultSupplyPriceSource === 'market'}
                onClick={() => updateSettings({ defaultSupplyPriceSource: 'market' })}
                className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                  settings.defaultSupplyPriceSource === 'market'
                    ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)] font-semibold'
                    : 'bg-[var(--thl-bg)] text-[var(--thl-text)] border-[var(--thl-border)] hover:border-[var(--thl-accent)]'
                }`}
              >
                {s.supplySourceMarket}
              </button>
            </div>
            <span className="text-xs text-[var(--thl-text-muted)]">
              {s.supplyPriceSourceHint}
            </span>
          </div>

          {/* Default RTC Human Delay */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="settings-rtc-delay" className="text-sm font-medium text-[var(--thl-text)]">
                {s.rtcDelayLabel}
              </label>
              <span className="font-mono text-xs font-semibold tabular-nums text-[var(--thl-accent)]">
                {settings.defaultRtcHumanDelaySec.toFixed(1)}s
              </span>
            </div>
            <input
              id="settings-rtc-delay"
              type="range"
              min={0}
              max={2}
              step={0.1}
              value={settings.defaultRtcHumanDelaySec}
              onChange={(e) =>
                updateSettings({ defaultRtcHumanDelaySec: Number(e.target.value) })
              }
              className="w-full accent-[var(--thl-accent)] cursor-pointer"
            />
            <span className="text-xs text-[var(--thl-text-muted)]">{s.rtcDelayHint}</span>
          </div>

          {/* Default Hunt Duration */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="settings-hunt-minutes" className="text-sm font-medium text-[var(--thl-text)]">
                {s.huntDurationLabel}
              </label>
              <span className="font-mono text-xs font-semibold tabular-nums text-[var(--thl-accent)]">
                {settings.defaultHuntMinutes} {s.huntMinutesUnit}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="settings-hunt-minutes"
                type="number"
                min={15}
                max={480}
                step={5}
                value={settings.defaultHuntMinutes}
                onChange={(e) =>
                  updateSettings({ defaultHuntMinutes: Number(e.target.value) })
                }
                className="w-28 min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm tabular-nums text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
              {[30, 60, 120].map((presetMin) => (
                <button
                  key={presetMin}
                  type="button"
                  onClick={() => updateSettings({ defaultHuntMinutes: presetMin })}
                  className={`min-h-[40px] px-3 rounded-lg border font-mono text-xs tabular-nums cursor-pointer transition-colors ${
                    settings.defaultHuntMinutes === presetMin
                      ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)] text-[var(--thl-accent)] font-semibold'
                      : 'bg-[var(--thl-bg)] border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                  }`}
                >
                  {presetMin}m
                </button>
              ))}
            </div>
            <span className="text-xs text-[var(--thl-text-muted)]">{s.huntDurationHint}</span>
          </div>
        </div>
      </section>

      {/* Section 3: Equipment & Upgrade Advisor */}
      <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--thl-border)] pb-4">
          <div className="flex items-start gap-3">
            <Shield className="w-5 h-5 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--thl-text)]">
                {s.sectionEquipmentTitle}
              </h2>
              <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                {s.sectionEquipmentSub}
              </p>
            </div>
          </div>

          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('equipment')}
              className="min-h-[36px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] cursor-pointer transition-colors whitespace-nowrap"
            >
              {s.openEquipmentBtn}
            </button>
          )}
        </div>

        {/* Auto-sync Equipment Bonuses (OFF by default) */}
        <label className="flex items-start justify-between gap-4 rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-border)] p-4 cursor-pointer">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-[var(--thl-text)]">
                {s.autoSyncGearLabel}
              </span>
              <span
                className={`text-[11px] font-mono font-semibold ${
                  settings.autoSyncEquipmentBonuses
                    ? 'text-[var(--thl-accent)]'
                    : 'text-[var(--thl-text-muted)]'
                }`}
              >
                {settings.autoSyncEquipmentBonuses ? s.statusOn : s.statusOff}
              </span>
            </div>
            <span className="text-xs text-[var(--thl-text-muted)]">{s.autoSyncGearHint}</span>
            <span className="text-[11px] text-[var(--thl-text-muted)]/85">
              {s.autoSyncDefaultOffNote}
            </span>
          </div>
          <input
            type="checkbox"
            checked={settings.autoSyncEquipmentBonuses}
            onChange={(e) =>
              updateSettings({ autoSyncEquipmentBonuses: e.target.checked })
            }
            className="w-5 h-5 mt-0.5 accent-[var(--thl-accent)] cursor-pointer shrink-0"
          />
        </label>

        {/* Recommender Defaults */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Default Focus */}
          <div className="flex flex-col gap-2">
            <label htmlFor="settings-rec-focus" className="text-sm font-medium text-[var(--thl-text)]">
              {s.recommenderFocusLabel}
            </label>
            <select
              id="settings-rec-focus"
              value={settings.defaultRecommenderFocus}
              onChange={(e) =>
                updateSettings({
                  defaultRecommenderFocus: e.target.value as UpgradeFocus,
                })
              }
              className="min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] cursor-pointer"
            >
              <option value="defense">{dict.equipment.focusDefense}</option>
              <option value="attack">{dict.equipment.focusAttack}</option>
              <option value="healing">{dict.equipment.focusHealing}</option>
            </select>
            <span className="text-xs text-[var(--thl-text-muted)]">
              {s.recommenderFocusHint}
            </span>
          </div>

          {/* Default Playstyle */}
          <div className="flex flex-col gap-2">
            <label htmlFor="settings-rec-playstyle" className="text-sm font-medium text-[var(--thl-text)]">
              {s.recommenderPlaystyleLabel}
            </label>
            <select
              id="settings-rec-playstyle"
              value={settings.defaultRecommenderPlaystyle}
              onChange={(e) =>
                updateSettings({
                  defaultRecommenderPlaystyle: e.target.value as PlaystyleMode,
                })
              }
              className="min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] cursor-pointer"
            >
              <option value="solo">{dict.equipment.playstyleSolo}</option>
              <option value="party">{dict.equipment.playstyleParty}</option>
            </select>
            <span className="text-xs text-[var(--thl-text-muted)]">
              {s.recommenderPlaystyleHint}
            </span>
          </div>

          {/* Knight Preferred Weapon Class */}
          <div className="flex flex-col gap-2">
            <label htmlFor="settings-ek-weapon" className="text-sm font-medium text-[var(--thl-text)]">
              {s.knightWeaponClassLabel}
            </label>
            <select
              id="settings-ek-weapon"
              value={settings.defaultKnightWeaponClass}
              onChange={(e) =>
                updateSettings({
                  defaultKnightWeaponClass: e.target.value as KnightMeleeClass,
                })
              }
              className="min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] cursor-pointer"
            >
              <option value="axe">Axe</option>
              <option value="sword">Sword</option>
              <option value="club">Mace (Club)</option>
            </select>
            <span className="text-xs text-[var(--thl-text-muted)]">
              {s.knightWeaponClassHint}
            </span>
          </div>

          {/* Paladin Preferred Weapon Class */}
          <div className="flex flex-col gap-2">
            <label htmlFor="settings-rp-weapon" className="text-sm font-medium text-[var(--thl-text)]">
              {s.paladinWeaponClassLabel}
            </label>
            <select
              id="settings-rp-weapon"
              value={settings.defaultPaladinWeaponClass}
              onChange={(e) =>
                updateSettings({
                  defaultPaladinWeaponClass: e.target.value as PaladinWeaponClass,
                })
              }
              className="min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] cursor-pointer"
            >
              <option value="bow">Bow</option>
              <option value="crossbow">Crossbow</option>
            </select>
            <span className="text-xs text-[var(--thl-text-muted)]">
              {s.paladinWeaponClassHint}
            </span>
          </div>
        </div>
      </section>

      {/* Section 4: Hunt Reports Default Title Format */}
      <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 flex flex-col gap-4">
        <div className="flex items-start gap-3 border-b border-[var(--thl-border)] pb-4">
          <Clock className="w-5 h-5 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--thl-text)]">
              {s.sectionReportsTitle}
            </h2>
            <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
              {s.sectionReportsSub}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 max-w-xl">
          <span className="text-sm font-medium text-[var(--thl-text)]">
            {s.reportTitleTimeRefLabel}
          </span>
          <div
            role="radiogroup"
            aria-label={s.reportTitleTimeRefLabel}
            className="grid grid-cols-3 gap-2"
          >
            {(
              [
                { id: 'start' as ReportTitleTimeRef, label: s.reportTitleRefStart },
                { id: 'end' as ReportTitleTimeRef, label: s.reportTitleRefEnd },
                { id: 'range' as ReportTitleTimeRef, label: s.reportTitleRefRange },
              ] as const
            ).map((opt) => {
              const active = settings.reportTitleTimeRef === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => updateSettings({ reportTitleTimeRef: opt.id })}
                  className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)] font-semibold'
                      : 'bg-[var(--thl-bg)] text-[var(--thl-text)] border-[var(--thl-border)] hover:border-[var(--thl-accent)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
            <span className="text-[var(--thl-text-muted)]">
              {s.reportTitlePreviewLabel}{' '}
              <span className="font-mono tabular-nums text-[var(--thl-text)]">
                {formatReportTitleFromSession(
                  '2026-12-23, 16:56:00',
                  '2026-12-23, 17:56:00',
                  settings.reportTitleTimeRef,
                  locale,
                )}
              </span>
            </span>
          </div>
          <span className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
            {s.reportTitleTimeRefHint}
          </span>
        </div>
      </section>

      {/* Section 5: Default Import Folders (Images vs Hunting_Session) */}
      <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--thl-border)] pb-4">
          <div className="flex items-start gap-3">
            <FolderOpen className="w-5 h-5 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--thl-text)]">
                {s.sectionImportFoldersTitle}
              </h2>
              <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                {s.sectionImportFoldersSub}
              </p>
              <p className="text-[11px] text-[var(--thl-text-muted)] mt-1">
                {formatMsg(s.importFoldersUserScopeNote, { scope: userScopeLabel })} ·{' '}
                <span className="text-[var(--thl-text)] font-medium">{s.importFoldersDistinctRule}</span>
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] px-3.5 py-2.5">
          {s.importFoldersBrowserNote}
          {!pickerSupport.canUseNativeDirectoryPicker && (
            <span className="block mt-1 text-amber-400">{s.folderIframeFallbackNote}</span>
          )}
        </p>

        {folderError && (
          <div
            role="alert"
            className="rounded-lg bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{folderError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4">
          {(
            [
              {
                kind: 'images' as const,
                inputId: 'settings-image-folder',
                label: s.imageFolderLabel,
                hint: s.imageFolderHint,
                draft: imageFolderDraft,
                setDraft: setImageFolderDraft,
                saved: settings.defaultImageImportFolder,
                handle: handles.images,
                dirRef: imageDirInputRef,
              },
              {
                kind: 'huntSession' as const,
                inputId: 'settings-hunt-session-folder',
                label: s.huntSessionFolderLabel,
                hint: s.huntSessionFolderHint,
                draft: huntFolderDraft,
                setDraft: setHuntFolderDraft,
                saved: settings.defaultHuntSessionImportFolder,
                handle: handles.huntSession,
                dirRef: huntDirInputRef,
              },
            ] as const
          ).map((item) => {
            const hasChanges = item.draft.trim() !== item.saved.trim();
            return (
              <div
                key={item.kind}
                className="rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-border)] p-4 flex flex-col gap-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={item.inputId}
                    className="text-sm font-medium text-[var(--thl-text)]"
                  >
                    {item.label}
                  </label>
                  {item.handle && (
                    <span className="text-[11px] font-mono text-emerald-400 inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{s.folderLinkedBadge}</span>
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id={item.inputId}
                    type="text"
                    value={item.draft}
                    onChange={(e) => {
                      setFolderError(null);
                      item.setDraft(e.target.value);
                    }}
                    placeholder={s.folderPlaceholderEmpty}
                    className="flex-1 min-h-[40px] px-3 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] font-mono text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                  />
                  {hasChanges && (
                    <button
                      type="button"
                      onClick={() => void handleSaveFolderPath(item.kind, item.draft)}
                      className="min-h-[40px] px-3 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold cursor-pointer hover:opacity-90 whitespace-nowrap"
                    >
                      {s.savePathBtn}
                    </button>
                  )}
                </div>

                <span className="text-[11px] text-[var(--thl-text-muted)] font-mono break-all">
                  {item.hint}
                </span>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handlePickFolderSetting(item.kind)}
                    className="min-h-[34px] px-3 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
                    <span>{s.linkFolderBtn}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const def = getRubinOtDefaultFolder(item.kind);
                      item.setDraft(def);
                      void handleSaveFolderPath(item.kind, def);
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] cursor-pointer"
                  >
                    {s.useRubinotDefaultBtn}
                  </button>

                  {item.draft.trim() && (
                    <button
                      type="button"
                      onClick={() => void handleCopyFolderPath(item.draft)}
                      className="min-h-[34px] px-3 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{s.copyPathBtn}</span>
                    </button>
                  )}

                  {(item.saved.trim() || item.handle || item.draft.trim()) && (
                    <button
                      type="button"
                      onClick={() => {
                        clearFolderDraftOverride(item.kind);
                        setFolderError(null);
                        void clearDefaultFolder(item.kind).then(() =>
                          showToast(s.folderClearedToast),
                        );
                      }}
                      className="min-h-[34px] px-3 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] hover:border-rose-500/60 text-xs font-medium text-[var(--thl-text-muted)] hover:text-rose-300 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{s.clearFolderBtn}</span>
                    </button>
                  )}

                  <input
                    ref={item.dirRef}
                    type="file"
                    aria-hidden="true"
                    tabIndex={-1}
                    className="sr-only"
                    {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                    onChange={(e) => {
                      void handleFallbackDirectorySelected(item.kind, e.target.files);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 5: Local Cache Diagnostics & Reset */}
      <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--thl-border)] pb-4">
          <div className="flex items-start gap-3">
            <Database className="w-5 h-5 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--thl-text)]">
                {s.sectionCacheTitle}
              </h2>
              <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                {s.sectionCacheSub}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetSettings}
            className="min-h-[40px] px-3.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-semibold text-[var(--thl-text)] inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap self-start sm:self-center"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
            <span>{s.resetDefaultsBtn}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Cached Loadouts */}
          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-xs text-[var(--thl-text-muted)] block truncate">
                {s.cacheLoadoutsLabel}
              </span>
              <span className="font-mono text-sm font-semibold tabular-nums text-[var(--thl-text)]">
                {diagnostics.equippedLoadoutProfiles} {s.profilesUnit}
              </span>
            </div>
            <button
              type="button"
              disabled={diagnostics.equippedLoadoutProfiles === 0}
              onClick={() => handleClearCacheTarget('loadouts')}
              className="min-h-[34px] px-2.5 rounded-lg border border-[var(--thl-border)] hover:border-[var(--thl-accent)] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium text-[var(--thl-text)] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{s.cacheClearBtn}</span>
            </button>
          </div>

          {/* Cached Recommender Prefs */}
          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-xs text-[var(--thl-text-muted)] block truncate">
                {s.cacheRecommenderLabel}
              </span>
              <span className="font-mono text-sm font-semibold tabular-nums text-[var(--thl-text)]">
                {diagnostics.skippedRecommenderItems} {s.itemsUnit} · {diagnostics.recommenderProfiles}{' '}
                {s.profilesUnit}
              </span>
            </div>
            <button
              type="button"
              disabled={diagnostics.recommenderProfiles === 0}
              onClick={() => handleClearCacheTarget('recommender')}
              className="min-h-[34px] px-2.5 rounded-lg border border-[var(--thl-border)] hover:border-[var(--thl-accent)] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium text-[var(--thl-text)] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{s.cacheClearBtn}</span>
            </button>
          </div>

          {/* Cached Creatures */}
          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-xs text-[var(--thl-text-muted)] block truncate">
                {s.cacheCreaturesLabel}
              </span>
              <span className="font-mono text-sm font-semibold tabular-nums text-[var(--thl-text)]">
                {diagnostics.cachedCreaturesCount} {s.creaturesUnit}
              </span>
            </div>
            <button
              type="button"
              disabled={diagnostics.cachedCreaturesCount === 0}
              onClick={() => handleClearCacheTarget('creatures')}
              className="min-h-[34px] px-2.5 rounded-lg border border-[var(--thl-border)] hover:border-[var(--thl-accent)] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium text-[var(--thl-text)] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{s.cacheClearBtn}</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
