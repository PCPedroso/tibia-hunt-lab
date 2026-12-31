'use client';

import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  LifeBuoy,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { formatBrl } from '@/lib/billing';
import { useI18n } from '@/lib/i18n/context';
import {
  type SupportTicketRecord,
  type SupportTicketStatus,
  fetchAdminSupportTickets,
  updateSupportTicketStatus,
} from '@/lib/firebase/supportTicketService';

interface AdminSupportTicketsTabProps {
  currentUser: User;
  onToast: (msg: string) => void;
  onError: (msg: string) => void;
}

const STATUS_BADGE: Record<SupportTicketStatus, { label: string; cls: string }> = {
  open: {
    label: 'Aberto',
    cls: 'bg-amber-500/15 text-amber-300 border border-amber-500/35',
  },
  in_review: {
    label: 'Em análise',
    cls: 'bg-sky-500/15 text-sky-300 border border-sky-500/35',
  },
  resolved: {
    label: 'Resolvido',
    cls: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35',
  },
};

export function AdminSupportTicketsTab({
  currentUser,
  onToast,
  onError,
}: AdminSupportTicketsTabProps) {
  const { locale } = useI18n();
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | SupportTicketStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAdminSupportTickets();
      setTickets(list);
      setNotes((prev) => {
        const next = { ...prev };
        for (const t of list) {
          if (next[t.ticketId] === undefined && t.resolutionNote) {
            next[t.ticketId] = t.resolutionNote;
          }
        }
        return next;
      });
    } catch {
      onError('Não foi possível carregar os tickets de suporte. Confirme se as firestore.rules foram publicadas.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    const timerId = window.setTimeout(() => {
      void loadTickets();
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [loadTickets]);

  const handleCopy = async (value: string) => {
    try {
      await navigator.clipboard?.writeText(value);
      setCopiedId(value);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard failures in restricted environments.
    }
  };

  const handleUpdate = async (
    ticket: SupportTicketRecord,
    nextStatus: SupportTicketStatus,
  ) => {
    setBusyId(ticket.ticketId);
    try {
      const note = notes[ticket.ticketId] ?? ticket.resolutionNote ?? '';
      await updateSupportTicketStatus(currentUser, ticket.ticketId, {
        status: nextStatus,
        resolutionNote: note,
      });
      setTickets((prev) =>
        prev.map((t) =>
          t.ticketId === ticket.ticketId
            ? {
                ...t,
                status: nextStatus,
                resolutionNote: note.trim() || null,
                resolvedBy: currentUser.email ?? t.resolvedBy,
                updatedAtMs: Date.now(),
              }
            : t,
        ),
      );
      onToast(
        nextStatus === 'resolved'
          ? `Ticket ${ticket.ticketId} marcado como resolvido.`
          : `Ticket ${ticket.ticketId} atualizado para ${STATUS_BADGE[nextStatus].label}.`,
      );
    } catch {
      onError('Não foi possível atualizar o ticket.');
    } finally {
      setBusyId(null);
    }
  };

  const filtered =
    filter === 'all' ? tickets : tickets.filter((t) => t.status === filter);

  return (
    <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--thl-border)] pb-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[var(--thl-accent-soft)] border border-[var(--thl-accent)]/30 text-[var(--thl-accent)] flex items-center justify-center shrink-0">
            <LifeBuoy className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--thl-text)]">
              Tickets de suporte (Reembolsos)
            </h2>
            <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
              Chamados abertos automaticamente pelos compradores apenas quando ocorre falha real no reembolso.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadTickets()}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-semibold text-[var(--thl-text)] cursor-pointer disabled:opacity-50 shrink-0 self-start sm:self-center"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-[var(--thl-accent)] ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Atualizar</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'open', 'in_review', 'resolved'] as const).map((statusKey) => {
          const active = filter === statusKey;
          const label =
            statusKey === 'all'
              ? `Todos (${tickets.length})`
              : `${STATUS_BADGE[statusKey].label} (${tickets.filter((t) => t.status === statusKey).length})`;
          return (
            <button
              key={statusKey}
              type="button"
              onClick={() => setFilter(statusKey)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                active
                  ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)]'
                  : 'bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {loading && tickets.length === 0 ? (
        <div className="flex items-center gap-2 py-6 text-xs text-[var(--thl-text-muted)]">
          <Loader2 className="w-4 h-4 animate-spin text-[var(--thl-accent)]" aria-hidden="true" />
          <span>Carregando tickets...</span>
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-xs text-[var(--thl-text-muted)] py-4">
          Nenhum ticket de reembolso encontrado neste filtro.
        </p>
      ) : (
        <div className="divide-y divide-[var(--thl-border)]">
          {filtered.map((ticket) => {
            const badge = STATUS_BADGE[ticket.status];
            const isBusy = busyId === ticket.ticketId;
            return (
              <div key={ticket.ticketId} className="py-4 space-y-3 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold ${badge.cls}`}>
                        {ticket.status === 'resolved' ? (
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <Clock className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span>{badge.label}</span>
                      </span>
                      <span className="font-mono font-bold text-[var(--thl-accent)] tabular-nums">
                        {formatBrl(ticket.amountBrl)}
                      </span>
                      <span className="font-mono text-[var(--thl-text)]">
                        {ticket.ownerEmail}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--thl-text-muted)]">
                      <button
                        type="button"
                        onClick={() => void handleCopy(ticket.orderId)}
                        className="inline-flex items-center gap-1 font-mono hover:text-[var(--thl-accent)] cursor-pointer"
                      >
                        <span>Order: {ticket.orderId}</span>
                        {copiedId === ticket.orderId ? (
                          <Check className="w-3 h-3 text-emerald-300" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3 h-3" aria-hidden="true" />
                        )}
                      </button>
                      {ticket.errorCode && (
                        <span className="font-mono text-rose-300">
                          Erro: {ticket.errorCode}
                        </span>
                      )}
                      {ticket.xRequestId && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(ticket.xRequestId ?? '')}
                          className="inline-flex items-center gap-1 font-mono hover:text-[var(--thl-accent)] cursor-pointer"
                        >
                          <span>x-request-id: {ticket.xRequestId}</span>
                          {copiedId === ticket.xRequestId ? (
                            <Check className="w-3 h-3 text-emerald-300" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3 h-3" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <span className="font-mono text-[11px] text-[var(--thl-text-muted)] shrink-0">
                    {ticket.createdAtMs
                      ? new Date(ticket.createdAtMs).toLocaleString(locale)
                      : '—'}
                  </span>
                </div>

                <p className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] px-3 py-2 text-[var(--thl-text)] leading-relaxed">
                  {ticket.reason}
                </p>

                <div className="flex flex-col md:flex-row md:items-center gap-2">
                  <input
                    type="text"
                    maxLength={500}
                    value={notes[ticket.ticketId] ?? ''}
                    onChange={(e) =>
                      setNotes((prev) => ({
                        ...prev,
                        [ticket.ticketId]: e.target.value,
                      }))
                    }
                    placeholder="Nota de resolução (opcional)"
                    className="flex-1 min-h-[36px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                  />
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {ticket.status !== 'in_review' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUpdate(ticket, 'in_review')}
                        className="min-h-[36px] px-3 rounded-lg bg-sky-500/15 border border-sky-500/35 hover:border-sky-400 text-sky-200 font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Em análise
                      </button>
                    )}
                    {ticket.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUpdate(ticket, 'resolved')}
                        className="min-h-[36px] px-3 rounded-lg bg-emerald-500/15 border border-emerald-500/35 hover:border-emerald-400 text-emerald-200 font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Marcar resolvido
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
