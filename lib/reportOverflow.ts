import type { PlanTier } from '@/lib/plans';

/**
 * Tempo de vida (em memória, nunca persistido) do relatório mais antigo do
 * plano Gratuito quando a cota salva está cheia e um novo relatório entra.
 */
export const TEMP_REPORT_TTL_MINUTES = 30;
export const TEMP_REPORT_TTL_MS = TEMP_REPORT_TTL_MINUTES * 60 * 1000;

/**
 * O que acontece quando um usuário LOGADO importa um relatório com a cota
 * salva cheia:
 * - `free-demote`: o novo relatório fica salvo; o mais antigo passa a existir
 *   só em memória por TEMP_REPORT_TTL_MINUTES e depois é removido.
 * - `free-discard-and-demote`: já existe um relatório em contagem. Ele é
 *   apagado na hora; o salvo mais antigo entra na contagem; o novo fica salvo.
 * - `replace-oldest`: Pro/Elite. O relatório salvo mais antigo é substituído
 *   (com confirmação) pelo novo. Não há contagem de tempo.
 */
export type ReportOverflowKind =
  | 'free-demote'
  | 'free-discard-and-demote'
  | 'replace-oldest';

export interface ResolveReportOverflowInput {
  isSignedIn: boolean;
  tier: PlanTier;
  savedCount: number;
  maxSaved: number;
  hasTemporary: boolean;
}

export function resolveReportOverflow({
  isSignedIn,
  tier,
  savedCount,
  maxSaved,
  hasTemporary,
}: ResolveReportOverflowInput): ReportOverflowKind | null {
  if (!isSignedIn) return null;
  if (maxSaved <= 0 || savedCount < maxSaved) return null;
  if (tier === 'free') {
    return hasTemporary ? 'free-discard-and-demote' : 'free-demote';
  }
  if (tier === 'pro' || tier === 'elite') return 'replace-oldest';
  return null;
}

/** Retorna o item com menor `createdAtMs` (o mais antigo), ou null se vazio. */
export function pickOldestReport<T extends { createdAtMs: number }>(
  reports: readonly T[],
): T | null {
  let oldest: T | null = null;
  for (const report of reports) {
    if (oldest === null || report.createdAtMs < oldest.createdAtMs) {
      oldest = report;
    }
  }
  return oldest;
}
