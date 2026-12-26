'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { AlertTriangle, CheckCircle2, Upload } from 'lucide-react';
import { ImportFolderBar } from '@/components/ImportFolderBar';
import { SupplyItemCombobox } from '@/components/SupplyItemCombobox';
import {
  buildAnalyserExtra,
  crossCheckWithReport,
  inspectPngFingerprint,
  parseNativeCaptureFilename,
  readAnalyserCapture,
  readSkillsCapture,
  SPRITE_SIZE,
  type AnalyserCapture,
  type AnalyserIssue,
  type AnalyserPanelKind,
  type BaseReportTotals,
  type NativeCaptureName,
  type PixelImage,
  type SkillsCapture,
  type SpriteImage,
} from '@/lib/analyserImage';
import type { SkillsEvaluationResult } from '@/lib/skillsAnomaly';
import { decodePrintBlob, hasPngSignature, PrintDecodeError } from '@/lib/analyserImageDecode';
import { useI18n } from '@/lib/i18n/context';
import type { AnalyserExtraData } from '@/lib/realReports';
import {
  learnSupplyIcon,
  loadSupplyDictionary,
  matchSupplyIcon,
  saveSupplyDictionary,
  type SupplyIconEntry,
  type SupplyIconMatch,
} from '@/lib/supplyIconDictionary';

/**
 * Importação de dados extras a partir de um print nativo do jogo (ADR-11).
 * A imagem é decodificada e lida só no navegador e descartada em seguida: nunca é enviada nem salva.
 */
export interface AnalyserImageImportProps {
  onApply: (extra: AnalyserExtraData) => void;
  /** Injetável para testes; o padrão decodifica com canvas. */
  decodeImage?: (blob: Blob) => Promise<PixelImage>;
  /** Injetável para testes; o padrão é o localStorage do navegador. */
  storage?: Storage | null;
  /** Totais do relatório (.json/.txt) já importado, para conferir se o print é da mesma hunt. */
  baseReport?: BaseReportTotals;
  /** Nomes de itens com preço conhecido (sugestões ao nomear os ícones). */
  knownItemNames?: string[];
  /** Diz se o app sabe o preço do item com esse nome (para avisar antes de salvar). */
  isPriced?: (name: string) => boolean;
  /** Callback opcional acionado quando o mesmo PNG é lido para o painel Skills. */
  onSkillsRead?: (capture: SkillsCapture | null, fileName?: string) => void;
  /** Resultado da avaliação de anomalias calculado pelo componente pai. */
  skillsEvaluation?: SkillsEvaluationResult | null;
  /** Estado controlado do toggle "Atualizar Skills do personagem ao salvar". */
  applySkillsChecked?: boolean;
  onToggleApplySkills?: (checked: boolean) => void;
  /** Permite trocar o personagem alvo direto a partir de um alerta crítico. */
  canSwitchCharacter?: boolean;
  onSwitchCharacter?: () => void;
  /** Acionado quando um print começa a ser lido (upload, drag ou Ctrl+V) para o modal focar esta etapa. */
  onPrintActivity?: () => void;
}

interface ReadResult {
  capture: AnalyserCapture;
  skills: SkillsCapture | null;
  nativeName: NativeCaptureName | null;
  /** null = desconhecido (imagem colada: o navegador recodifica o arquivo). */
  nativeStructure: boolean | null;
  matches: SupplyIconMatch[];
}

const PANEL_LABELS: Record<AnalyserPanelKind, string> = {
  hunt: 'Hunt',
  supply: 'Supply',
  impact: 'Impact',
  loot: 'Loot',
  input: 'Input',
};

function SpriteThumb({ sprite }: { sprite: SpriteImage }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const width = sprite.width || SPRITE_SIZE;
  const height = sprite.height || SPRITE_SIZE;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || typeof ImageData === 'undefined') return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    const expected = width * height * 4;
    if (sprite.data.length < expected) return;
    const img = ctx.createImageData(width, height);
    img.data.set(sprite.data.subarray(0, expected));
    ctx.putImageData(img, 0, 0);
  }, [sprite, width, height]);
  return (
    <div
      aria-hidden="true"
      className="w-10 h-10 p-1 shrink-0 flex items-center justify-center rounded border border-[var(--thl-border)] bg-[var(--thl-bg)] overflow-hidden"
    >
      <canvas
        ref={ref}
        width={width}
        height={height}
        className="w-full h-full object-contain [image-rendering:pixelated]"
      />
    </div>
  );
}

function groupIssues(issues: AnalyserIssue[]): Array<{ issue: AnalyserIssue; count: number }> {
  const map = new Map<string, { issue: AnalyserIssue; count: number }>();
  for (const issue of issues) {
    const key = `${issue.severity}:${issue.code}:${issue.panel ?? ''}`;
    const cur = map.get(key);
    if (cur) cur.count++;
    else map.set(key, { issue, count: 1 });
  }
  return [...map.values()].sort((a, b) => (a.issue.severity === b.issue.severity ? 0 : a.issue.severity === 'error' ? -1 : 1));
}

export function AnalyserImageImport({
  onApply,
  decodeImage,
  storage,
  baseReport,
  knownItemNames,
  isPriced,
  onSkillsRead,
  skillsEvaluation,
  applySkillsChecked,
  onToggleApplySkills,
  canSwitchCharacter,
  onSwitchCharacter,
  onPrintActivity,
}: AnalyserImageImportProps) {
  const { locale, dict, formatMsg } = useI18n();
  const d = dict.reports;
  const inputRef = useRef<HTMLInputElement>(null);
  const readToken = useRef(0);
  const dictionaryRef = useRef<SupplyIconEntry[]>([]);
  const [status, setStatus] = useState<'idle' | 'reading' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReadResult | null>(null);
  const [itemNames, setItemNames] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const readBlob = useCallback(
    async (blob: Blob, fileName?: string) => {
      onPrintActivity?.();
      const token = ++readToken.current;
      setStatus('reading');
      setError(null);
      setResult(null);
      try {
        const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
        if (!hasPngSignature(head)) throw new PrintDecodeError('not_png', 'not png');
        let nativeStructure: boolean | null = null;
        let nativeName: NativeCaptureName | null = null;
        if (fileName) {
          nativeStructure = inspectPngFingerprint(new Uint8Array(await blob.arrayBuffer())).looksNative;
          nativeName = parseNativeCaptureFilename(fileName);
        }
        const pixels = await (decodeImage ?? decodePrintBlob)(blob);
        const capture = readAnalyserCapture(pixels);
        let skills: SkillsCapture | null = null;
        try {
          const readSkills = readSkillsCapture(pixels);
          skills = readSkills.found ? readSkills : null;
        } catch {
          skills = null;
        }
        const entries = loadSupplyDictionary(storage);
        dictionaryRef.current = entries;
        const matches = (capture.supply?.items ?? []).map((item) => matchSupplyIcon(entries, item.sprite));
        if (token !== readToken.current) return;
        setResult({ capture, skills, nativeName, nativeStructure, matches });
        setItemNames(matches.map((m) => m.name ?? ''));
        setStatus('done');
        onSkillsRead?.(skills, fileName);
      } catch (err) {
        if (token !== readToken.current) return;
        setStatus('idle');
        onSkillsRead?.(null, fileName);
        if (err instanceof PrintDecodeError && err.code === 'not_png') setError(d.printErrNotPng);
        else if (err instanceof PrintDecodeError && err.code === 'too_large') setError(d.printErrTooLarge);
        else setError(`${d.ocrErrorPrefix}${err instanceof Error ? err.message : ''}`.trim());
      }
    },
    [
      decodeImage,
      storage,
      d.printErrNotPng,
      d.printErrTooLarge,
      d.ocrErrorPrefix,
      onSkillsRead,
      onPrintActivity,
    ],
  );

  // Ctrl+V em qualquer lugar do modal com uma imagem copiada.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const it of Array.from(items)) {
        if (it.kind === 'file' && it.type.startsWith('image/')) {
          const file = it.getAsFile();
          if (file) {
            e.preventDefault();
            void readBlob(file);
            return;
          }
        }
      }
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [readBlob]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void readBlob(file, file.name);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void readBlob(file, file.name);
  };

  const openPicker = () => inputRef.current?.click();

  const handleApply = () => {
    if (!result || !result.capture.ok) return;
    const { capture } = result;
    let entries = dictionaryRef.current;
    (capture.supply?.items ?? []).forEach((item, i) => {
      const name = itemNames[i]?.trim();
      if (name) entries = learnSupplyIcon(entries, item.sprite, name);
    });
    dictionaryRef.current = entries;
    saveSupplyDictionary(entries, storage);
    onApply(buildAnalyserExtra(capture, itemNames));
  };

  const capture = result?.capture;
  const grouped = capture
    ? groupIssues([...capture.issues, ...(baseReport ? crossCheckWithReport(capture, baseReport) : [])])
    : [];
  const hasErrors = grouped.some((g) => g.issue.severity === 'error');
  const panelsFound = capture
    ? (Object.keys(PANEL_LABELS) as AnalyserPanelKind[]).filter((k) => capture.panelsFound[k]).map((k) => PANEL_LABELS[k])
    : [];
  const fmt = (n: number) => n.toLocaleString(locale);
  const capturedWhen = result?.nativeName
    ? new Date(result.nativeName.capturedAtLocal).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })
    : null;

  const summary: Array<[string, number | undefined]> = capture
    ? [
        [d.extraGoldValueLabel, capture.supply?.goldValue],
        [d.extraDamageTotalLabel, capture.impact?.damageTotal],
        [d.extraHealingTotalLabel, capture.impact?.healingTotal],
        [d.extraLootGoldValueLabel, capture.loot?.goldValue],
        [d.extraDamageReceivedLabel, capture.input?.receivedTotal],
      ]
    : [];

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="flex flex-col gap-3"
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/png"
        data-testid="analyser-print-input"
        aria-label={d.printChooseBtn}
        className="sr-only"
        tabIndex={-1}
        onChange={handleFileChange}
      />

      {/* Idle State: Compact toolbar + informational OCR preview card */}
      {(!capture || !result) && (
        <>
          <div
            className={`rounded-lg border p-3.5 flex flex-col gap-2.5 bg-[var(--thl-bg)] transition-colors ${
              isDragging
                ? 'border-dashed border-[var(--thl-accent)]'
                : 'border-[var(--thl-border)] hover:border-[var(--thl-accent)]/60'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openPicker}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
                <span>{d.choosePrintFileBtn}</span>
              </button>

              <ImportFolderBar
                kind="images"
                variant="toolbar"
                onSelectFile={(file) => void readBlob(file, file.name)}
              />
            </div>

            <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
              {d.printPngHint} {d.ocrPasteHint}
            </p>
          </div>

          {status === 'reading' && (
            <p role="status" className="text-xs text-[var(--thl-text-muted)]">
              {d.ocrAnalyzingLabel}
            </p>
          )}

          {error && (
            <p role="alert" className="flex items-start gap-1.5 text-xs text-rose-400">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}

          {status === 'idle' && (
            <div className="rounded-lg border border-[var(--thl-border)] bg-[var(--thl-card-high)] p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[var(--thl-text)] truncate">
                  {d.printIdleCardTitle}
                </span>
                <span className="font-mono text-[11px] text-[var(--thl-text-muted)] shrink-0">
                  {d.printIdleCardBadge}
                </span>
              </div>
              <p className="text-xs text-[var(--thl-text-muted)]">
                {d.printIdleCardPanelsLabel}{' '}
                <span className="text-[var(--thl-text)]">
                  Hunt · Supply · Impact · Loot · Skills
                </span>
                .
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 pt-2 border-t border-[var(--thl-border)] font-mono text-[11px] tabular-nums text-[var(--thl-text-muted)]">
                <div className="flex items-center justify-between">
                  <span className="font-sans">Supplies</span>
                  <span>— gp</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-sans">Loot</span>
                  <span>— gp</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-sans">Dano / Impact</span>
                  <span>—</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-sans">Skills</span>
                  <span>—</span>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Loaded State: Compact summary header with discreet Replace Print action */}
      {capture && result && (
        <div
          className={`flex flex-col rounded-lg border bg-[var(--thl-bg)] overflow-hidden transition-colors ${
            isDragging
              ? 'border-dashed border-[var(--thl-accent)]'
              : 'border-[var(--thl-border)]'
          }`}
        >
          {/* Thin top bar matching Stitch Frame 2 */}
          <div className="px-3.5 py-2.5 border-b border-[var(--thl-border)] flex flex-wrap items-start justify-between gap-2">
            <div className="flex flex-col gap-0.5 min-w-0 flex-1">
              <span className="font-mono text-xs text-[var(--thl-text)]">
                {formatMsg(d.printPanelsFound, { panels: panelsFound.length ? panelsFound.join(' · ') : '—' })}
              </span>
              {result.nativeName && capturedWhen && (
                <span className="text-[11px] text-[var(--thl-text-muted)]">
                  {formatMsg(d.printCapturedAt, {
                    character: result.nativeName.characterName,
                    level: result.nativeName.level,
                    when: capturedWhen,
                  })}
                </span>
              )}
              <span
                className={`text-[11px] ${
                  result.nativeStructure ? 'text-emerald-400' : 'text-[var(--thl-text-muted)]'
                }`}
              >
                {result.nativeStructure ? d.printSealNative : d.printSealOther}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <ImportFolderBar
                kind="images"
                variant="toolbar"
                onSelectFile={(file) => void readBlob(file, file.name)}
              />
              <button
                type="button"
                onClick={openPicker}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] transition-colors cursor-pointer whitespace-nowrap"
              >
                {d.replacePrintBtn}
              </button>
            </div>
          </div>

          <div className="p-3.5 flex flex-col gap-3">
            {error && (
              <p role="alert" className="flex items-start gap-1.5 text-xs text-rose-400">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">{d.printIssuesTitle}</span>
              {grouped.length === 0 ? (
              <p className="flex items-center gap-1.5 text-xs text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{d.printAllChecksPass}</span>
              </p>
            ) : (
              <ul className="flex flex-col gap-1" role={hasErrors ? 'alert' : undefined}>
                {grouped.map(({ issue, count }) => (
                  <li
                    key={`${issue.severity}:${issue.code}:${issue.panel ?? ''}`}
                    className={`flex items-start gap-1.5 text-xs ${issue.severity === 'error' ? 'text-rose-400' : 'text-amber-400'}`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      {issue.code.startsWith('read.') && issue.panel ? `${PANEL_LABELS[issue.panel]} Analyser: ` : ''}
                      {d.printIssueMessages[issue.code] ?? issue.message}
                      {count > 1 ? ` ×${count}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {summary.some(([, v]) => v !== undefined) && (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs">
              {summary
                .filter(([, v]) => v !== undefined)
                .map(([label, v]) => (
                  <div key={label} className="flex items-baseline justify-between gap-2">
                    <dt className="text-[var(--thl-text-muted)]">{label}</dt>
                    <dd className="font-mono tabular-nums text-[var(--thl-text)]">{fmt(v as number)}</dd>
                  </div>
                ))}
            </dl>
          )}

          {capture.impact && capture.impact.types.length > 0 && (
            <p className="text-xs font-mono tabular-nums text-[var(--thl-text-muted)]">
              {capture.impact.types
                .map((t) => `${t.element ?? '?'} ${fmt(t.value)} (${t.percent}%)`)
                .join(' · ')}
            </p>
          )}

          {capture.supply && capture.supply.items.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">{d.printItemsTitle}</span>
              <p className="text-xs text-[var(--thl-text-muted)]">{d.printItemsHint}</p>
              {capture.supply.possiblyTruncated && (
                <p className="flex items-start gap-1.5 text-xs text-amber-400">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{d.printItemsTruncated}</span>
                </p>
              )}
              <ul className="flex flex-col gap-2">
                {capture.supply.items.map((item, i) => {
                  const match = result.matches[i];
                  const name = itemNames[i] ?? '';
                  const recognized = !!match?.name && match.name === name;
                  const suggestions = (match?.suggestions ?? []).filter((s) => s.name !== name);
                  return (
                    <li key={item.index} className="flex items-center gap-2.5">
                      <SpriteThumb sprite={item.sprite} />
                      <span className="w-14 shrink-0 text-right font-mono tabular-nums text-xs text-[var(--thl-text)]">
                        {item.count === null ? '—' : `×${fmt(item.count)}`}
                      </span>
                      <div className="flex flex-col gap-1 flex-1 min-w-0">
                        <SupplyItemCombobox
                          value={name}
                          onChange={(nextValue) =>
                            setItemNames((prev) => prev.map((n, idx) => (idx === i ? nextValue : n)))
                          }
                          options={knownItemNames ?? []}
                          ariaLabel={formatMsg(d.printItemNameLabel, { n: i + 1 })}
                          placeholder={d.supplyNamePlaceholder}
                          maxLength={60}
                        />
                        {name.trim() && isPriced && !isPriced(name.trim()) && (
                          <span className="text-[11px] text-amber-400">{d.printItemUnpriced}</span>
                        )}
                        {recognized && (
                          <span className="text-[11px] text-emerald-400">{d.printItemRecognized}</span>
                        )}
                        {!recognized && suggestions.length > 0 && (
                          <span className="flex flex-wrap gap-1">
                            {suggestions.map((s) => (
                              <button
                                key={s.name}
                                type="button"
                                onClick={() =>
                                  setItemNames((prev) => prev.map((n, idx) => (idx === i ? s.name : n)))
                                }
                                className="px-2 py-0.5 rounded-lg border border-[var(--thl-border)] text-[11px] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer"
                              >
                                {s.name}
                              </button>
                            ))}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {result.skills && (
            <div
              className={`rounded-lg border p-3 flex flex-col gap-2 text-xs ${
                skillsEvaluation?.severity === 'critical'
                  ? 'border-rose-500/50 bg-rose-500/10'
                  : skillsEvaluation?.severity === 'warn'
                    ? 'border-amber-500/45 bg-amber-500/10'
                    : 'border-[var(--thl-border)] bg-[var(--thl-bg)]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[var(--thl-text)]">
                  {d.printSkillsDetectedTitle}
                </span>
                {skillsEvaluation?.severity === 'critical' && (
                  <span className="text-[11px] font-semibold text-rose-300">
                    {d.printSkillsSeverityCriticalTitle}
                  </span>
                )}
                {skillsEvaluation?.severity === 'warn' && (
                  <span className="text-[11px] font-semibold text-amber-300">
                    {d.printSkillsSeverityWarnTitle}
                  </span>
                )}
                {skillsEvaluation?.severity === 'info' && (
                  <span className="text-[11px] font-medium text-emerald-300">
                    {d.printSkillsSeverityInfoTitle}
                  </span>
                )}
              </div>

              {!result.skills.ok ? (
                <p className="flex items-start gap-1.5 text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{d.printSkillsCollapsedWarn}</span>
                </p>
              ) : skillsEvaluation ? (
                <>
                  {!skillsEvaluation.hasChanges ? (
                    <p className="flex items-center gap-1.5 text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{d.printSkillsNoChanges}</span>
                    </p>
                  ) : (
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                      {skillsEvaluation.diffs.map((diff) => {
                        const label = d.printSkillsFieldLabels[diff.field];
                        const suffix =
                          diff.field === 'critChancePct' || diff.field === 'critExtraDmgPct'
                            ? '%'
                            : '';
                        return (
                          <div
                            key={diff.field}
                            className="flex items-baseline justify-between gap-2"
                          >
                            <dt className="text-[var(--thl-text-muted)]">
                              {label}
                              {diff.sourceSkill ? ` (${diff.sourceSkill})` : ''}
                            </dt>
                            <dd className="font-mono tabular-nums text-[var(--thl-text)]">
                              {fmt(diff.from)}
                              {suffix} → {fmt(diff.to)}
                              {suffix}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  )}

                  {skillsEvaluation.flags.length > 0 && (
                    <ul className="flex flex-col gap-1" role={skillsEvaluation.severity === 'critical' ? 'alert' : undefined}>
                      {skillsEvaluation.flags.map((flag, idx) => {
                        const template = d.skillsAnomalyMessages[flag.code] ?? flag.code;
                        const text = formatMsg(template, flag.params);
                        return (
                          <li
                            key={`${flag.code}-${idx}`}
                            className={`flex items-start gap-1.5 ${
                              flag.severity === 'critical'
                                ? 'text-rose-300'
                                : flag.severity === 'warn'
                                  ? 'text-amber-300'
                                  : 'text-emerald-300'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                            <span>{text}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {skillsEvaluation.hasChanges && onToggleApplySkills && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--thl-border)]/70">
                      <label className="flex items-center gap-2 min-h-[36px] cursor-pointer text-[var(--thl-text)]">
                        <input
                          type="checkbox"
                          checked={Boolean(applySkillsChecked)}
                          onChange={(e) => onToggleApplySkills(e.target.checked)}
                          className="h-4 w-4 shrink-0 accent-[var(--thl-accent)]"
                        />
                        <span>{d.printSkillsApplyToggle}</span>
                      </label>
                      {skillsEvaluation.severity === 'critical' &&
                        canSwitchCharacter &&
                        onSwitchCharacter && (
                          <button
                            type="button"
                            onClick={onSwitchCharacter}
                            className="min-h-[36px] px-3 rounded-lg border border-rose-400/60 bg-rose-500/15 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {d.charPickerSwitchBtn}
                          </button>
                        )}
                    </div>
                  )}
                </>
              ) : (
                <p className="font-mono tabular-nums text-[var(--thl-text-muted)]">
                  {result.skills.fieldsRead.join(' · ')}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-col items-end gap-1 pt-2 border-t border-[var(--thl-border)]">
            <button
              type="button"
              onClick={handleApply}
              disabled={!capture.ok}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-4 rounded-lg bg-[var(--thl-accent-soft)] border border-[var(--thl-accent)] text-xs font-semibold text-[var(--thl-accent)] hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {d.printApplyBtn}
            </button>
            {!capture.ok && <span className="text-xs text-[var(--thl-text-muted)]">{d.printApplyBlocked}</span>}
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
