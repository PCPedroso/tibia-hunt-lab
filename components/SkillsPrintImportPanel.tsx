'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ScanLine,
  Upload,
  X,
} from 'lucide-react';
import { ImportExportHelpButton } from '@/components/ImportExportHelpButton';
import { ImportFolderBar } from '@/components/ImportFolderBar';
import {
  inspectPngFingerprint,
  parseNativeCaptureFilename,
  readSkillsCapture,
  type PixelImage,
  type SkillsCapture,
} from '@/lib/analyserImage';
import { decodePrintBlob, hasPngSignature, PrintDecodeError } from '@/lib/analyserImageDecode';
import { formatNumber } from '@/lib/potions';
import { VOCATION_META, type VocationId } from '@/lib/spells';
import { useI18n } from '@/lib/i18n/context';

export interface SkillsPrintImportPanelProps {
  vocation: VocationId;
  onApply: (capture: SkillsCapture, meta: { characterName?: string }) => void;
  /** Injetável para testes; o padrão decodifica o PNG localmente via canvas. */
  decodeImage?: (blob: Blob) => Promise<PixelImage>;
  compact?: boolean;
  onClose?: () => void;
}

interface SkillsReadState {
  capture: SkillsCapture;
  characterName?: string;
  nativeStructure: boolean | null;
}

const MELEE_SKILL_LABEL: Record<'sword' | 'axe' | 'club', string> = {
  sword: 'Sword',
  axe: 'Axe',
  club: 'Club',
};

export function SkillsPrintImportPanel({
  vocation,
  onApply,
  decodeImage,
  compact = false,
  onClose,
}: SkillsPrintImportPanelProps) {
  const { locale, dict, formatMsg } = useI18n();
  const sDict = dict.spells;
  const inputRef = useRef<HTMLInputElement>(null);
  const readToken = useRef(0);
  const [status, setStatus] = useState<'idle' | 'reading' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SkillsReadState | null>(null);
  const [showAllDetails, setShowAllDetails] = useState(false);

  const readBlob = useCallback(
    async (blob: Blob, fileName?: string) => {
      const token = ++readToken.current;
      setStatus('reading');
      setError(null);
      setResult(null);
      try {
        const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
        if (!hasPngSignature(head)) throw new PrintDecodeError('not_png', 'not png');

        const [nativeCheck, pixels] = await Promise.all([
          fileName
            ? blob.arrayBuffer().then((buf) => inspectPngFingerprint(new Uint8Array(buf)).looksNative)
            : Promise.resolve(null),
          (decodeImage ?? decodePrintBlob)(blob),
        ]);
        if (token !== readToken.current) return;

        const capture = readSkillsCapture(pixels);
        const nativeName = fileName ? parseNativeCaptureFilename(fileName) : null;
        setResult({
          capture,
          characterName: nativeName?.characterName,
          nativeStructure: nativeCheck,
        });
        setStatus('done');
      } catch (err) {
        if (token !== readToken.current) return;
        if (err instanceof PrintDecodeError && err.code === 'not_png') {
          setError(dict.reports.printErrNotPng);
        } else if (err instanceof PrintDecodeError && err.code === 'too_large') {
          setError(dict.reports.printErrTooLarge);
        } else {
          setError(`${dict.reports.ocrErrorPrefix}${err instanceof Error ? err.message : ''}`.trim());
        }
        setStatus('idle');
      }
    },
    [decodeImage, dict.reports.ocrErrorPrefix, dict.reports.printErrNotPng, dict.reports.printErrTooLarge],
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void readBlob(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [readBlob]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void readBlob(file, file.name);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (file) void readBlob(file, file.name);
  };

  const handleDropZoneKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      inputRef.current?.click();
    }
  };

  const cap = result?.capture;

  const extraTiles = cap
    ? [
        cap.hitPoints !== undefined ? { label: 'Hit Points', value: formatNumber(cap.hitPoints, 0, locale) } : null,
        cap.mana !== undefined ? { label: 'Mana', value: formatNumber(cap.mana, 0, locale) } : null,
        cap.capacity !== undefined ? { label: 'Capacity', value: `${formatNumber(cap.capacity, 0, locale)} oz` } : null,
        cap.speed !== undefined ? { label: 'Speed', value: formatNumber(cap.speed, 0, locale) } : null,
        cap.attackValue !== undefined ? { label: 'Attack Value', value: formatNumber(cap.attackValue, 0, locale) } : null,
        cap.defenceValue !== undefined ? { label: 'Defence Value', value: formatNumber(cap.defenceValue, 0, locale) } : null,
        cap.armorValue !== undefined ? { label: 'Armor Value', value: formatNumber(cap.armorValue, 0, locale) } : null,
        cap.mantraValue !== undefined ? { label: 'Mantra Value', value: formatNumber(cap.mantraValue, 0, locale) } : null,
        cap.mitigationPct !== undefined ? { label: 'Mitigation', value: `+${cap.mitigationPct}%` } : null,
        cap.damageHealingBonus !== undefined
          ? { label: 'Dmg/Healing', value: formatNumber(cap.damageHealingBonus, 0, locale) }
          : null,
        cap.fist !== undefined ? { label: 'Fist', value: String(cap.fist) } : null,
        cap.club !== undefined ? { label: 'Club', value: String(cap.club) } : null,
        cap.sword !== undefined ? { label: 'Sword', value: String(cap.sword) } : null,
        cap.axe !== undefined ? { label: 'Axe', value: String(cap.axe) } : null,
        cap.distance !== undefined ? { label: 'Distance', value: String(cap.distance) } : null,
        cap.shielding !== undefined ? { label: 'Shielding', value: String(cap.shielding) } : null,
        cap.fishing !== undefined ? { label: 'Fishing', value: String(cap.fishing) } : null,
        cap.xpGainRatePct !== undefined ? { label: 'XP Gain Rate', value: `${formatNumber(cap.xpGainRatePct, 0, locale)}%` } : null,
        cap.experience !== undefined ? { label: 'Experience', value: formatNumber(cap.experience, 0, locale) } : null,
        cap.staminaText ? { label: 'Stamina', value: cap.staminaText } : null,
        cap.foodText ? { label: 'Food', value: cap.foodText } : null,
        cap.offlineTrainingText ? { label: 'Offline Tr.', value: cap.offlineTrainingText } : null,
        cap.storeBoostText ? { label: 'Store Boost', value: cap.storeBoostText } : null,
        cap.soulPoints !== undefined ? { label: 'Soul Points', value: String(cap.soulPoints) } : null,
      ].filter((x): x is { label: string; value: string } => x !== null)
    : [];

  return (
    <div
      className={`rounded-xl border border-[var(--thl-accent)]/35 bg-[var(--thl-bg)] ${
        compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ScanLine className="w-4 h-4 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--thl-text)] truncate">
              {sDict.skillsPrintPanelTitle}
            </p>
            <p className="text-[11px] text-[var(--thl-text-muted)]">
              {sDict.skillsPrintPanelHint}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <ImportExportHelpButton compact={compact} />
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={dict.common.close}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-card)] transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.common.close}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-card)] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <ImportFolderBar
        kind="images"
        compact={compact}
        onSelectFile={(file) => void readBlob(file, file.name)}
      />

      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={handleDropZoneKeyDown}
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        className={`flex flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-[var(--thl-border)] hover:border-[var(--thl-accent)] bg-[var(--thl-card)]/60 text-center transition-colors cursor-pointer ${
          compact ? 'px-3 py-3' : 'px-4 py-4'
        }`}
      >
        <Upload className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
        <p className="text-xs font-medium text-[var(--thl-text)]">{sDict.skillsPrintDropTitle}</p>
        <p className="text-[11px] text-[var(--thl-text-muted)]">{sDict.skillsPrintDropHint}</p>
        <input
          ref={inputRef}
          type="file"
          accept="image/png"
          onChange={handleFileChange}
          className="sr-only"
          aria-label={sDict.skillsPrintDropTitle}
        />
      </div>

      {status === 'reading' && (
        <p className="text-xs text-[var(--thl-text-muted)] font-mono">{dict.reports.ocrAnalyzingLabel}</p>
      )}

      {error && (
        <p className="text-xs text-rose-500 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}

      {cap && (
        <div className="rounded-lg border border-[var(--thl-border)] bg-[var(--thl-card)] p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--thl-text-muted)]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--thl-text)]">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
              {result.characterName
                ? `${result.characterName} · ${cap.fieldsRead.length} ${sDict.skillsPrintFieldsUnit}`
                : `${cap.fieldsRead.length} ${sDict.skillsPrintFieldsUnit}`}
            </span>
            {result.nativeStructure === false && (
              <span className="text-amber-500">{dict.reports.printSealOther}</span>
            )}
          </div>

          {cap.issues.length > 0 && (
            <ul className="space-y-1 text-xs">
              {cap.issues.map((issue, idx) => (
                <li
                  key={`${issue.code}-${idx}`}
                  className={issue.severity === 'error' ? 'text-rose-500' : 'text-amber-500'}
                >
                  {issue.message}
                </li>
              ))}
            </ul>
          )}

          {cap.ok && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                {cap.level !== undefined && (
                  <div className="rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] px-2.5 py-1.5">
                    <span className="block text-[10px] text-[var(--thl-text-muted)]">Level</span>
                    <span className="font-mono font-semibold text-[var(--thl-text)]">{cap.level}</span>
                  </div>
                )}
                {cap.magic !== undefined && (
                  <div className="rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] px-2.5 py-1.5">
                    <span className="block text-[10px] text-[var(--thl-text-muted)]">Magic Level</span>
                    <span className="font-mono font-semibold text-[var(--thl-text)]">{cap.magic}</span>
                  </div>
                )}
                {vocation === 'ek' && cap.bestEkMeleeSkill && (
                  <div className="rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] px-2.5 py-1.5">
                    <span className="block text-[10px] text-[var(--thl-text-muted)]">
                      {formatMsg(sDict.skillsPrintEkBestLabel, {
                        skill: MELEE_SKILL_LABEL[cap.bestEkMeleeSkill.skill],
                      })}
                    </span>
                    <span className="font-mono font-semibold text-[var(--thl-text)]">
                      {cap.bestEkMeleeSkill.value}
                    </span>
                  </div>
                )}
                {vocation === 'em' && cap.fist !== undefined && (
                  <div className="rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] px-2.5 py-1.5">
                    <span className="block text-[10px] text-[var(--thl-text-muted)]">Fist Fighting</span>
                    <span className="font-mono font-semibold text-[var(--thl-text)]">{cap.fist}</span>
                  </div>
                )}
                {vocation === 'rp' && cap.distance !== undefined && (
                  <div className="rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] px-2.5 py-1.5">
                    <span className="block text-[10px] text-[var(--thl-text-muted)]">Distance Fighting</span>
                    <span className="font-mono font-semibold text-[var(--thl-text)]">{cap.distance}</span>
                  </div>
                )}
                {cap.critChancePct !== undefined && (
                  <div className="rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] px-2.5 py-1.5">
                    <span className="block text-[10px] text-[var(--thl-text-muted)]">Critical Chance</span>
                    <span className="font-mono font-semibold text-[var(--thl-text)]">{cap.critChancePct}%</span>
                  </div>
                )}
                {cap.critExtraDmgPct !== undefined && (
                  <div className="rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] px-2.5 py-1.5">
                    <span className="block text-[10px] text-[var(--thl-text-muted)]">Critical Extra</span>
                    <span className="font-mono font-semibold text-[var(--thl-text)]">{cap.critExtraDmgPct}%</span>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-[var(--thl-text-muted)] leading-relaxed">
                {formatMsg(sDict.skillsPrintSafetyNote, {
                  voc: VOCATION_META[vocation].short,
                })}
              </p>

              {extraTiles.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowAllDetails((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--thl-accent)] hover:underline cursor-pointer"
                  >
                    {showAllDetails ? (
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {formatMsg(sDict.skillsPrintAllDetailsToggle, {
                        count: extraTiles.length,
                      })}
                    </span>
                  </button>
                  {showAllDetails && (
                    <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
                      {extraTiles.map((tile) => (
                        <div
                          key={tile.label}
                          className="rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] px-2 py-1 flex items-center justify-between gap-2"
                        >
                          <span className="text-[var(--thl-text-muted)] truncate">{tile.label}</span>
                          <span className="font-mono font-medium text-[var(--thl-text)] shrink-0">
                            {tile.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => onApply(cap, { characterName: result.characterName })}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {compact ? sDict.skillsPrintApplyCharBtn : sDict.skillsPrintApplyCombatBtn}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
