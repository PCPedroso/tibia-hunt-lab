'use client';

import Image from 'next/image';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  HelpCircle,
  Loader2,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { decodePrintBlob, PrintDecodeError } from '@/lib/analyserImageDecode';
import {
  type HuntFinderErrorCode,
  type HuntFinderParsedData,
  formatHuntRateRange,
  parseHuntFinderImage,
} from '@/lib/huntFinderImage';
import {
  type CreatureBestiaryInfo,
  normalizeCreatureLookupKey,
} from '@/lib/creatures';
import {
  fetchCreaturesBestiary,
  getCachedCreaturesSnapshot,
} from '@/lib/creatureCache';
import {
  type RubinotHuntRecord,
  publishRubinotHunt,
} from '@/lib/firebase/huntCatalogSync';
import { useI18n } from '@/lib/i18n/context';
import { useAuth } from '@/lib/firebase/auth-context';

export interface HuntFinderImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPublished: (record: RubinotHuntRecord) => void;
}

type ModalStatus =
  | { kind: 'idle' }
  | { kind: 'reading' }
  | { kind: 'rejected'; code: HuntFinderErrorCode | 'decode_error'; reasons: string[] }
  | { kind: 'verified'; parsed: HuntFinderParsedData }
  | { kind: 'publishing'; parsed: HuntFinderParsedData }
  | { kind: 'published'; record: RubinotHuntRecord };

export function HuntFinderImportModal({
  isOpen,
  onClose,
  onPublished,
}: HuntFinderImportModalProps) {
  const { dict, formatMsg } = useI18n();
  const { user, signInWithGoogle } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<ModalStatus>({ kind: 'idle' });
  const [isDragging, setIsDragging] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftLocation, setDraftLocation] = useState('');
  const [draftCreaturesText, setDraftCreaturesText] = useState('');
  const [publishError, setPublishError] = useState<string | null>(null);
  const [bestiaryMap, setBestiaryMap] = useState<Record<string, CreatureBestiaryInfo>>({});
  const [isCheckingBestiary, setIsCheckingBestiary] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [helpImgError, setHelpImgError] = useState(false);

  const resetState = useCallback(() => {
    setStatus({ kind: 'idle' });
    setIsDragging(false);
    setDraftName('');
    setDraftLocation('');
    setDraftCreaturesText('');
    setPublishError(null);
    setBestiaryMap({});
  }, []);

  const handleClose = useCallback(() => {
    setIsHelpOpen(false);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isHelpOpen) {
          e.stopPropagation();
          setIsHelpOpen(false);
          return;
        }
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [isOpen, isHelpOpen, handleClose]);

  const draftCreaturesList = useMemo(
    () =>
      Array.from(
        new Set(
          draftCreaturesText
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line.length >= 2),
        ),
      ),
    [draftCreaturesText],
  );

  const checkBestiaryForCreatures = useCallback(async (names: string[]) => {
    if (names.length === 0) return;
    const cached = getCachedCreaturesSnapshot(names);
    setBestiaryMap(cached);
    const missing = names.filter((n) => !cached[normalizeCreatureLookupKey(n)]);
    if (missing.length === 0) return;
    setIsCheckingBestiary(true);
    try {
      const fetched = await fetchCreaturesBestiary(missing);
      setBestiaryMap((prev) => ({ ...prev, ...fetched }));
    } catch {
      // Bestiary preview is informative only
    } finally {
      setIsCheckingBestiary(false);
    }
  }, []);

  const processFile = useCallback(
    async (file: File) => {
      setPublishError(null);
      setStatus({ kind: 'reading' });

      try {
        const buffer = await file.arrayBuffer();
        const fileBytes = new Uint8Array(buffer);
        const blob = new Blob([fileBytes], { type: file.type || 'image/png' });
        const decoded = await decodePrintBlob(blob);

        const result = parseHuntFinderImage(decoded, {
          fileBytes,
          fileName: file.name,
        });

        if (!result.ok) {
          setStatus({
            kind: 'rejected',
            code: result.code,
            reasons: result.reasons,
          });
          return;
        }

        setDraftName(result.data.name);
        setDraftLocation(result.data.location);
        setDraftCreaturesText(result.data.creatures.join('\n'));
        setStatus({ kind: 'verified', parsed: result.data });
        void checkBestiaryForCreatures(result.data.creatures);
      } catch (err) {
        if (err instanceof PrintDecodeError) {
          setStatus({
            kind: 'rejected',
            code: 'decode_error',
            reasons: [err.message],
          });
        } else {
          setStatus({
            kind: 'rejected',
            code: 'decode_error',
            reasons: [err instanceof Error ? err.message : 'Unable to decode PNG.'],
          });
        }
      }
    },
    [checkBestiaryForCreatures],
  );

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void processFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const handlePublish = async () => {
    if (status.kind !== 'verified') return;
    if (!user) {
      setPublishError(dict.spells.huntFinderAuthRequired);
      return;
    }

    const finalName = draftName.trim();
    const finalLocation = draftLocation.trim();
    if (finalName.length < 2 || finalLocation.length < 2 || draftCreaturesList.length === 0) {
      setPublishError(dict.spells.huntFinderInvalidFields);
      return;
    }

    setPublishError(null);
    setStatus({ kind: 'publishing', parsed: status.parsed });

    try {
      const record = await publishRubinotHunt({
        name: finalName,
        location: finalLocation,
        minLevel: status.parsed.minLevel,
        xpPerHourMin: status.parsed.xpPerHourMin,
        xpPerHourMax: status.parsed.xpPerHourMax,
        lootPerHourMin: status.parsed.lootPerHourMin,
        lootPerHourMax: status.parsed.lootPerHourMax,
        creatures: draftCreaturesList,
        captureTimestamp: status.parsed.captureTimestamp,
      });
      setStatus({ kind: 'published', record });
      onPublished(record);
    } catch (err) {
      setPublishError(
        err instanceof Error && err.message.includes('permission')
          ? dict.spells.huntFinderRulesError
          : dict.spells.huntFinderPublishError,
      );
      setStatus({ kind: 'verified', parsed: status.parsed });
    }
  };

  const getRejectMessage = (code: HuntFinderErrorCode | 'decode_error'): string => {
    switch (code) {
      case 'non_native_png':
        return dict.spells.huntFinderRejectNonNative;
      case 'not_detail_view':
        return dict.spells.huntFinderRejectListView;
      case 'not_hunt_finder':
        return dict.spells.huntFinderRejectNotHuntFinder;
      case 'parse_failed':
        return dict.spells.huntFinderRejectParseFailed;
      case 'decode_error':
      default:
        return dict.spells.huntFinderRejectDecode;
    }
  };

  const matchedCount = draftCreaturesList.filter((name) =>
    Boolean(bestiaryMap[normalizeCreatureLookupKey(name)]),
  ).length;

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hunt-finder-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={handleClose}
            className="absolute inset-0 bg-black/65 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-[var(--thl-border)] bg-[var(--thl-card)] shadow-2xl p-4 sm:p-5 flex flex-col gap-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
                  <h2
                    id="hunt-finder-modal-title"
                    className="text-sm font-semibold text-[var(--thl-text)]"
                  >
                    {dict.spells.huntFinderModalTitle}
                  </h2>
                </div>
                <p className="text-[11px] text-[var(--thl-text-muted)] mt-1 leading-relaxed">
                  {dict.spells.huntFinderModalSubtitle}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsHelpOpen(true)}
                  aria-label={dict.spells.huntFinderHelpBtn}
                  title={dict.spells.huntFinderHelpBtn}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <HelpCircle
                    className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>{dict.spells.huntFinderHelpBtnCompact}</span>
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label={dict.spells.huntFinderCloseBtn}
                  className="p-1.5 rounded-lg text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-bg)] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {!user && (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 flex items-center justify-between gap-3">
                <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-snug">
                  {dict.spells.huntFinderAuthRequired}
                </p>
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="shrink-0 h-7 px-3 rounded-md bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                >
                  {dict.spells.huntFinderSignInBtn}
                </button>
              </div>
            )}

            {(status.kind === 'idle' || status.kind === 'reading' || status.kind === 'rejected') && (
              <div className="flex flex-col gap-3">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`rounded-xl border-2 border-dashed px-4 py-7 flex flex-col items-center justify-center text-center gap-2 transition-colors cursor-pointer ${
                    isDragging
                      ? 'border-[var(--thl-accent)] bg-[var(--thl-accent)]/10'
                      : 'border-[var(--thl-border)] bg-[var(--thl-bg)]/60 hover:border-[var(--thl-accent)]/60'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,.png"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                  {status.kind === 'reading' ? (
                    <>
                      <Loader2 className="w-6 h-6 text-[var(--thl-accent)] animate-spin" aria-hidden="true" />
                      <p className="text-xs font-medium text-[var(--thl-text)]">
                        {dict.spells.huntFinderVerifying}
                      </p>
                    </>
                  ) : (
                    <>
                      <Upload className="w-6 h-6 text-[var(--thl-accent)]" aria-hidden="true" />
                      <p className="text-xs font-medium text-[var(--thl-text)]">
                        {dict.spells.huntFinderDropTitle}
                      </p>
                      <p className="text-[11px] text-[var(--thl-text-muted)] max-w-sm leading-relaxed">
                        {dict.spells.huntFinderDropHint}
                      </p>
                    </>
                  )}
                </div>

                {status.kind === 'rejected' && (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 flex items-start gap-2.5"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0 flex flex-col gap-1">
                      <span className="text-xs font-semibold text-rose-600 dark:text-rose-300">
                        {dict.spells.huntFinderRejectTitle}
                      </span>
                      <p className="text-[11px] text-rose-700/90 dark:text-rose-200/90 leading-relaxed">
                        {getRejectMessage(status.code)}
                      </p>
                      <button
                        type="button"
                        onClick={() => setIsHelpOpen(true)}
                        className="self-start mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-rose-700 dark:text-rose-200 underline underline-offset-2 hover:opacity-80 cursor-pointer"
                      >
                        <HelpCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{dict.spells.huntFinderHelpBtn}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {(status.kind === 'verified' || status.kind === 'publishing') && (
              <div className="flex flex-col gap-3">
                <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/[0.07] px-3 py-2 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    {status.parsed.needsConfirmation
                      ? dict.spells.huntFinderVerifiedNeedsReview
                      : dict.spells.huntFinderVerifiedOk}
                  </span>
                </div>

                <div className="rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] px-3 py-2.5 grid grid-cols-3 gap-2">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-[10px] text-[var(--thl-text-muted)] flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                      {dict.spells.huntFinderLevelLabel}
                    </span>
                    <span className="text-xs font-mono font-bold tabular-nums text-[var(--thl-text)]">
                      {status.parsed.minLevel}+
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-[10px] text-[var(--thl-text-muted)] flex items-center gap-1">
                      <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                      XP/hr
                    </span>
                    <span className="text-xs font-mono font-bold tabular-nums text-[var(--thl-text)] truncate">
                      {formatHuntRateRange(
                        status.parsed.xpPerHourMin,
                        status.parsed.xpPerHourMax,
                      )}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-[10px] text-[var(--thl-text-muted)] flex items-center gap-1">
                      <Coins className="w-2.5 h-2.5" aria-hidden="true" />
                      Loot/hr
                    </span>
                    <span className="text-xs font-mono font-bold tabular-nums text-[var(--thl-text)] truncate">
                      {formatHuntRateRange(
                        status.parsed.lootPerHourMin,
                        status.parsed.lootPerHourMax,
                      )}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
                      {dict.spells.huntFinderNameLabel}
                    </span>
                    <input
                      type="text"
                      value={draftName}
                      readOnly={!status.parsed.uncertainFields.includes('name')}
                      onChange={(e) => setDraftName(e.target.value)}
                      className={`h-8 px-2.5 rounded-md border text-xs ${
                        status.parsed.uncertainFields.includes('name')
                          ? 'bg-[var(--thl-bg)] border-amber-500/60 text-[var(--thl-text)]'
                          : 'bg-[var(--thl-bg)]/60 border-[var(--thl-border)] text-[var(--thl-text)]'
                      }`}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[var(--thl-text-muted)] flex items-center gap-1">
                      <MapPin className="w-3 h-3" aria-hidden="true" />
                      {dict.spells.huntFinderLocationLabel}
                    </span>
                    <input
                      type="text"
                      value={draftLocation}
                      readOnly={!status.parsed.uncertainFields.includes('location')}
                      onChange={(e) => setDraftLocation(e.target.value)}
                      className={`h-8 px-2.5 rounded-md border text-xs ${
                        status.parsed.uncertainFields.includes('location')
                          ? 'bg-[var(--thl-bg)] border-amber-500/60 text-[var(--thl-text)]'
                          : 'bg-[var(--thl-bg)]/60 border-[var(--thl-border)] text-[var(--thl-text)]'
                      }`}
                    />
                  </label>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
                      {formatMsg(dict.spells.huntFinderCreaturesLabel, {
                        count: draftCreaturesList.length,
                      })}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-[var(--thl-text-muted)]">
                      {isCheckingBestiary
                        ? dict.spells.matrixBestiaryLoading
                        : formatMsg(dict.spells.matrixSummaryCoverage, {
                            matched: matchedCount,
                            total: draftCreaturesList.length,
                          })}
                    </span>
                  </div>

                  {status.parsed.uncertainFields.includes('creatures') ? (
                    <textarea
                      value={draftCreaturesText}
                      onChange={(e) => setDraftCreaturesText(e.target.value)}
                      rows={Math.min(8, Math.max(3, draftCreaturesList.length))}
                      className="w-full px-2.5 py-2 rounded-md border border-amber-500/60 bg-[var(--thl-bg)] text-xs font-mono text-[var(--thl-text)]"
                    />
                  ) : (
                    <div className="rounded-md border border-[var(--thl-border)] bg-[var(--thl-bg)]/60 divide-y divide-[var(--thl-border)]/60 max-h-44 overflow-y-auto">
                      {draftCreaturesList.map((name) => {
                        const info = bestiaryMap[normalizeCreatureLookupKey(name)];
                        return (
                          <div
                            key={name}
                            className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-[var(--thl-text)] truncate">{name}</span>
                            <span className="text-[10px] font-mono tabular-nums text-[var(--thl-text-muted)] shrink-0">
                              {info ? `HP ${info.hp.toLocaleString()}` : '—'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {publishError && (
                  <p role="alert" className="text-[11px] text-rose-500 font-medium">
                    {publishError}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={resetState}
                    disabled={status.kind === 'publishing'}
                    className="h-8 px-3 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] text-[11px] font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
                  >
                    {dict.spells.huntFinderAnotherBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePublish()}
                    disabled={!user || status.kind === 'publishing'}
                    className="inline-flex items-center gap-1.5 h-8 px-4 rounded-lg bg-[var(--thl-accent)] hover:opacity-90 disabled:opacity-50 text-[var(--thl-on-accent)] text-[11px] font-semibold cursor-pointer disabled:cursor-not-allowed"
                  >
                    {status.kind === 'publishing' && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>
                      {status.kind === 'publishing'
                        ? dict.spells.huntFinderPublishing
                        : dict.spells.huntFinderPublishBtn}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {status.kind === 'published' && (
              <div className="flex flex-col items-center text-center gap-3 py-4">
                <CheckCircle2 className="w-8 h-8 text-emerald-500" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-[var(--thl-text)]">
                    {formatMsg(dict.spells.huntFinderPublishedTitle, {
                      name: status.record.name,
                    })}
                  </p>
                  <p className="text-[11px] text-[var(--thl-text-muted)] mt-1">
                    {dict.spells.huntFinderPublishedDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetState();
                    handleClose();
                  }}
                  className="h-8 px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 cursor-pointer"
                >
                  {dict.spells.huntFinderDoneBtn}
                </button>
              </div>
            )}
          </motion.div>

          {isHelpOpen && (
            <div
              className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 overflow-y-auto"
              role="dialog"
              aria-modal="true"
              aria-labelledby="hunt-finder-help-title"
              onClick={(e) => {
                if (e.target === e.currentTarget) setIsHelpOpen(false);
              }}
            >
              <div className="w-full max-w-2xl rounded-2xl bg-[var(--thl-card)] border border-[var(--thl-border)] shadow-2xl flex flex-col max-h-[90vh]">
                <div className="px-5 py-4 border-b border-[var(--thl-border)] flex items-start justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <h3
                      id="hunt-finder-help-title"
                      className="font-display text-base md:text-lg font-bold text-[var(--thl-text)] flex items-center gap-2"
                    >
                      <HelpCircle
                        className="w-4 h-4 text-[var(--thl-accent)] shrink-0"
                        aria-hidden="true"
                      />
                      <span>{dict.spells.huntFinderHelpTitle}</span>
                    </h3>
                    <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                      {dict.spells.huntFinderHelpSubtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsHelpOpen(false)}
                    aria-label={dict.common.close}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-bg)] cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="p-5 overflow-y-auto flex flex-col gap-4">
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-2.5">
                    <AlertTriangle
                      className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="flex flex-col gap-1 min-w-0">
                      <span className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                        {dict.spells.huntFinderHelpWarningTitle}
                      </span>
                      <p className="text-xs text-amber-900/90 dark:text-amber-100/90 leading-relaxed">
                        {dict.spells.huntFinderHelpWarningBody}
                      </p>
                    </div>
                  </div>

                  {!helpImgError && (
                    <figure className="flex flex-col gap-2">
                      <div className="overflow-hidden rounded-xl border border-[var(--thl-border)] bg-[var(--thl-bg)]">
                        <Image
                          src="/images/hunt-finder-example.png"
                          alt={dict.spells.huntFinderHelpImgAlt}
                          width={900}
                          height={573}
                          sizes="(max-width: 768px) 100vw, 640px"
                          referrerPolicy="no-referrer"
                          onError={() => setHelpImgError(true)}
                          className="w-full h-auto block"
                        />
                      </div>
                      <figcaption className="text-[11px] text-[var(--thl-text-muted)] leading-snug">
                        {dict.spells.huntFinderHelpImgCaption}
                      </figcaption>
                    </figure>
                  )}

                  <div className="rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                    <h4 className="text-xs font-semibold text-[var(--thl-text)] uppercase tracking-wide">
                      {dict.spells.huntFinderHelpChecklistTitle}
                    </h4>

                    <div className="flex flex-col gap-2.5 text-xs">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-semibold text-[var(--thl-text)]">
                          {dict.spells.huntFinderHelpRule1Title}
                        </span>
                        <p className="text-[var(--thl-text-muted)] leading-relaxed">
                          {dict.spells.huntFinderHelpRule1Body}
                        </p>
                        <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-[var(--thl-text-muted)]">
                            {dict.spells.huntFinderHelpFilenameLabel}:
                          </span>
                          <code className="font-mono text-[var(--thl-accent)] break-all">
                            {dict.spells.huntFinderHelpFilenamePattern}
                          </code>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-[var(--thl-border)]/70 flex flex-col gap-0.5">
                        <span className="font-semibold text-[var(--thl-text)]">
                          {dict.spells.huntFinderHelpRule2Title}
                        </span>
                        <p className="text-[var(--thl-text-muted)] leading-relaxed">
                          {dict.spells.huntFinderHelpRule2Body}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-[var(--thl-border)]/70 flex flex-col gap-0.5">
                        <span className="font-semibold text-[var(--thl-text)]">
                          {dict.spells.huntFinderHelpRule3Title}
                        </span>
                        <p className="text-[var(--thl-text-muted)] leading-relaxed">
                          {dict.spells.huntFinderHelpRule3Body}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-[var(--thl-border)]/70 flex flex-col gap-0.5">
                        <span className="font-semibold text-[var(--thl-text)]">
                          {dict.spells.huntFinderHelpRule4Title}
                        </span>
                        <p className="text-[var(--thl-text-muted)] leading-relaxed">
                          {dict.spells.huntFinderHelpRule4Body}
                        </p>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-[var(--thl-text-muted)] flex items-start gap-1.5 leading-relaxed">
                    <ShieldCheck
                      className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{dict.spells.huntFinderHelpPrivacyNote}</span>
                  </p>
                </div>

                <div className="px-5 py-3.5 border-t border-[var(--thl-border)] flex items-center justify-end shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsHelpOpen(false)}
                    className="min-h-[38px] px-5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    {dict.spells.huntFinderHelpCloseBtn}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </AnimatePresence>
  );
}
