'use client';

import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  Gift,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import {
  type BillingTier,
  formatExpirationDate,
  isValidPromoCodeFormat,
  normalizePromoCode,
} from '@/lib/billing';
import {
  type PromoCodeEntry,
  createPromoCode,
  deletePromoCode,
  togglePromoCodeActive,
} from '@/lib/firebase/adminService';

interface AdminPromoCodesTabProps {
  currentUser: User;
  promoCodes: PromoCodeEntry[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AdminPromoCodesTab({
  currentUser,
  promoCodes,
  onRefresh,
  onToast,
  onError,
}: AdminPromoCodesTabProps) {
  const { locale, dict } = useI18n();
  const [codeInput, setCodeInput] = useState('DISCORDPRO');
  const [tierInput, setTierInput] = useState<BillingTier>('pro');
  const [durationDays, setDurationDays] = useState(7);
  const [maxRedemptions, setMaxRedemptions] = useState(50);
  const [validForDays, setValidForDays] = useState(14);
  const [noteInput, setNoteInput] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizePromoCode(codeInput);
    if (!isValidPromoCodeFormat(code)) {
      onError(dict.plans.promoInvalidFormat);
      return;
    }
    setBusyKey('create');
    try {
      await createPromoCode(currentUser, {
        code,
        tier: tierInput,
        durationDays,
        maxRedemptions,
        validForDays,
        note: noteInput,
      });
      setCodeInput('');
      setNoteInput('');
      setNowMs(Date.now());
      onToast(`Promo ${code} criada (${tierInput.toUpperCase()} · ${durationDays}d · ${maxRedemptions} vagas).`);
      await onRefresh();
    } catch {
      onError(dict.admin.errGeneric);
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggle = async (entry: PromoCodeEntry) => {
    setBusyKey(`toggle:${entry.code}`);
    try {
      await togglePromoCodeActive(currentUser, entry.code, !entry.active);
      onToast(`Promo ${entry.code} ${!entry.active ? 'reativada' : 'pausada'}.`);
      await onRefresh();
    } catch {
      onError(dict.admin.errGeneric);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (code: string) => {
    setBusyKey(`del:${code}`);
    try {
      await deletePromoCode(currentUser, code);
      onToast(`Promo ${code} removida.`);
      await onRefresh();
    } catch {
      onError(dict.admin.errGeneric);
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopyLink = async (code: string) => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    const link = `${origin}/?promo=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      onError(dict.admin.errGeneric);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-4">
        <div className="flex items-start gap-2.5">
          <Gift className="w-5 h-5 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="font-display text-base md:text-lg font-semibold text-[var(--thl-text)]">
              Criar código promocional (Discord)
            </h2>
            <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
              100% seguro no Starter Tier: validação atômica de vagas, validade e 1 resgate por conta direto nas regras do Firestore.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => void handleCreate(e)}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
        >
          <div className="lg:col-span-3">
            <label
              htmlFor="promo-code-input"
              className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
            >
              Código
            </label>
            <input
              id="promo-code-input"
              type="text"
              required
              maxLength={32}
              placeholder="DISCORDPRO"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              className="w-full min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm uppercase text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="promo-tier-select"
              className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
            >
              Plano
            </label>
            <select
              id="promo-tier-select"
              value={tierInput}
              onChange={(e) => setTierInput(e.target.value as BillingTier)}
              className="w-full min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] cursor-pointer"
            >
              <option value="pro">{dict.admin.tierPro}</option>
              <option value="elite">{dict.admin.tierElite}</option>
            </select>
          </div>

          <div className="lg:col-span-1">
            <label
              htmlFor="promo-duration-input"
              className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
            >
              Dias
            </label>
            <input
              id="promo-duration-input"
              type="number"
              min={1}
              max={365}
              required
              value={durationDays}
              onChange={(e) => setDurationDays(Math.max(1, Number(e.target.value) || 1))}
              className="w-full min-h-[42px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm tabular-nums text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
            />
          </div>

          <div className="lg:col-span-1">
            <label
              htmlFor="promo-max-input"
              className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
            >
              Vagas
            </label>
            <input
              id="promo-max-input"
              type="number"
              min={1}
              max={10000}
              required
              value={maxRedemptions}
              onChange={(e) => setMaxRedemptions(Math.max(1, Number(e.target.value) || 1))}
              className="w-full min-h-[42px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm tabular-nums text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
            />
          </div>

          <div className="lg:col-span-1">
            <label
              htmlFor="promo-valid-input"
              className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
            >
              Expira (d)
            </label>
            <input
              id="promo-valid-input"
              type="number"
              min={1}
              max={365}
              required
              value={validForDays}
              onChange={(e) => setValidForDays(Math.max(1, Number(e.target.value) || 1))}
              className="w-full min-h-[42px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm tabular-nums text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="promo-note-input"
              className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
            >
              Nota
            </label>
            <input
              id="promo-note-input"
              type="text"
              maxLength={160}
              placeholder="Lançamento Discord"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
            />
          </div>

          <div className="lg:col-span-2">
            <button
              type="submit"
              disabled={busyKey === 'create'}
              className="w-full min-h-[42px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Criar código</span>
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-3">
        <h2 className="font-display text-base font-semibold text-[var(--thl-text)]">
          Códigos criados ({promoCodes.length})
        </h2>

        {promoCodes.length === 0 ? (
          <p className="text-xs text-[var(--thl-text-muted)]">
            Nenhum código promocional cadastrado ainda.
          </p>
        ) : (
          <div className="divide-y divide-[var(--thl-border)]">
            {promoCodes.map((p) => {
              const expired = p.validUntilMs !== null && p.validUntilMs <= nowMs;
              const soldOut = p.redeemedCount >= p.maxRedemptions;
              return (
                <div
                  key={p.code}
                  className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-sm text-[var(--thl-text)]">
                        {p.code}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[var(--thl-accent-soft)] text-[var(--thl-accent)] font-semibold">
                        {p.tier.toUpperCase()} · {p.durationDays}d
                      </span>
                      <span className="font-mono text-[var(--thl-text-muted)] tabular-nums">
                        {p.redeemedCount} / {p.maxRedemptions}
                      </span>
                      {!p.active ? (
                        <span className="px-2 py-0.5 rounded bg-zinc-500/20 text-zinc-300 font-semibold">
                          Pausado
                        </span>
                      ) : expired ? (
                        <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 font-semibold">
                          Expirado
                        </span>
                      ) : soldOut ? (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-semibold">
                          Esgotado
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">
                          Ativo
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--thl-text-muted)]">
                      {p.validUntilMs
                        ? `Válido até ${formatExpirationDate(p.validUntilMs, locale)}`
                        : '—'}
                      {p.note ? ` · ${p.note}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyLink(p.code)}
                      className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text)] cursor-pointer"
                    >
                      {copiedCode === p.code ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedCode === p.code ? 'Link copiado' : 'Copiar link'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyKey === `toggle:${p.code}`}
                      onClick={() => void handleToggle(p)}
                      className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
                    >
                      {p.active ? (
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{p.active ? 'Pausar' : 'Ativar'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyKey === `del:${p.code}`}
                      onClick={() => void handleDelete(p.code)}
                      className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-rose-400 text-[11px] font-medium text-rose-300 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Excluir</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
