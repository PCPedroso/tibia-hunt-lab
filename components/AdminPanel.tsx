'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Crown,
  FolderGit2,
  Gift,
  History,
  LifeBuoy,
  Lock,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { GitHubSyncTab } from '@/components/GitHubSyncTab';
import { AdminPromoCodesTab } from '@/components/AdminPromoCodesTab';
import { AdminPixOrdersTab } from '@/components/AdminPixOrdersTab';
import { AdminSupportTicketsTab } from '@/components/AdminSupportTicketsTab';
import { formatExpirationDate } from '@/lib/billing';
import { useI18n } from '@/lib/i18n/context';
import {
  PLAN_LIMITS,
  PLAN_TIER_ORDER,
  type PlanTier,
  type SubscriptionPlan,
} from '@/lib/plans';
import {
  type AdminAuditAction,
  type AdminDashboardData,
  type AdminUserQuotaDetail,
  addAdminEmail,
  canModifyUserPlan,
  fetchAdminDashboardData,
  fetchAdminUserQuotaDetail,
  isRootAdminEmail,
  isValidEmailAddress,
  normalizeEmail,
  removeAdminEmail,
  revokePlanGrantByEmail,
  setUserPlanByEmail,
} from '@/lib/firebase/adminService';

interface AdminPanelProps {
  currentUser: User;
  isAdmin: boolean;
  onOwnPlanUpdated?: (plan: SubscriptionPlan) => void;
}

type AdminTab = 'users' | 'pix' | 'tickets' | 'promos' | 'admins' | 'audit' | 'github';

export function AdminPanel({
  currentUser,
  isAdmin,
  onOwnPlanUpdated,
}: AdminPanelProps) {
  const { locale, dict, formatMsg } = useI18n();

  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const actorEmail = normalizeEmail(currentUser.email ?? '');
  const isVerifiedAdmin = Boolean(
    isAdmin && actorEmail && currentUser.emailVerified,
  );

  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(isVerifiedAdmin);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Set Plan by Email Form
  const [planEmailInput, setPlanEmailInput] = useState('');
  const [planTierInput, setPlanTierInput] = useState<PlanTier>('pro');
  const [planDurationInput, setPlanDurationInput] = useState<string>('30');
  const [planNoteInput, setPlanNoteInput] = useState('');

  // Registered Users Filter
  const [userSearch, setUserSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'all' | PlanTier>('all');
  const [quotaMap, setQuotaMap] = useState<Record<string, AdminUserQuotaDetail>>({});
  const [loadingQuotaUid, setLoadingQuotaUid] = useState<string | null>(null);

  // Add Admin Form
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminNote, setNewAdminNote] = useState('');

  const tierLabel = useCallback(
    (tier: PlanTier): string => {
      if (tier === 'visitor') return dict.admin.tierVisitor;
      if (tier === 'pro') return dict.admin.tierPro;
      if (tier === 'elite') return dict.admin.tierElite;
      return dict.admin.tierFree;
    },
    [dict.admin],
  );

  const loadDashboard = useCallback(async () => {
    if (!isVerifiedAdmin) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const next = await fetchAdminDashboardData();
      setData(next);
    } catch {
      setErrorMsg(dict.admin.errGeneric);
    } finally {
      setLoading(false);
    }
  }, [isVerifiedAdmin, dict.admin.errGeneric]);

  useEffect(() => {
    if (!isVerifiedAdmin) return;
    let cancelled = false;
    void fetchAdminDashboardData()
      .then((next) => {
        if (!cancelled) {
          setData(next);
          setErrorMsg(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg(dict.admin.errGeneric);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isVerifiedAdmin, dict.admin.errGeneric]);

  const filteredUsers = useMemo(() => {
    const list = data?.users ?? [];
    const q = userSearch.trim().toLowerCase();
    return list.filter((u) => {
      if (tierFilter !== 'all' && u.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [data?.users, userSearch, tierFilter]);

  const paidUsersCount = useMemo(
    () =>
      (data?.users ?? []).filter((u) => u.tier === 'pro' || u.tier === 'elite')
        .length,
    [data?.users],
  );

  const rootAdminsCount = useMemo(
    () => (data?.admins ?? []).filter((a) => a.isRoot).length,
    [data?.admins],
  );

  if (!isVerifiedAdmin) {
    return null;
  }

  const normalizedPlanInputEmail = normalizeEmail(planEmailInput);
  const isPlanInputBlockedRoot =
    isValidEmailAddress(normalizedPlanInputEmail) &&
    !canModifyUserPlan(actorEmail, normalizedPlanInputEmail);

  const handleSetPlanByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setToastMsg(null);
    const email = normalizeEmail(planEmailInput);
    if (!isValidEmailAddress(email)) {
      setErrorMsg(dict.admin.errInvalidEmail);
      return;
    }
    if (!canModifyUserPlan(actorEmail, email)) {
      setErrorMsg(dict.admin.errRootSelfOnly);
      return;
    }

    const matchedUser = (data?.users ?? []).find((u) => u.email === email);
    const parsedDuration =
      planDurationInput === 'lifetime' ? null : Number(planDurationInput) || null;
    setBusyKey('form-set-plan');
    try {
      await setUserPlanByEmail(
        currentUser,
        email,
        planTierInput,
        matchedUser?.uid,
        planNoteInput,
        parsedDuration,
      );
      if (email === actorEmail) {
        onOwnPlanUpdated?.(PLAN_LIMITS[planTierInput]);
      }
      setPlanEmailInput('');
      setPlanNoteInput('');
      setToastMsg(
        formatMsg(dict.admin.planUpdatedToast, {
          email,
          tier: tierLabel(planTierInput),
        }),
      );
      await loadDashboard();
    } catch {
      setErrorMsg(dict.admin.errGeneric);
    } finally {
      setBusyKey(null);
    }
  };

  const handleChangeExistingUserTier = async (
    email: string,
    uid: string | undefined,
    nextTier: PlanTier,
  ) => {
    setErrorMsg(null);
    setToastMsg(null);
    if (!canModifyUserPlan(actorEmail, email)) {
      setErrorMsg(dict.admin.errRootSelfOnly);
      return;
    }

    setBusyKey(`tier:${email}`);
    try {
      await setUserPlanByEmail(currentUser, email, nextTier, uid);
      if (email === actorEmail) {
        onOwnPlanUpdated?.(PLAN_LIMITS[nextTier]);
      }
      setToastMsg(
        formatMsg(dict.admin.planUpdatedToast, {
          email,
          tier: tierLabel(nextTier),
        }),
      );
      await loadDashboard();
    } catch {
      setErrorMsg(dict.admin.errGeneric);
    } finally {
      setBusyKey(null);
    }
  };

  const handleRevokeGrant = async (email: string) => {
    setErrorMsg(null);
    setToastMsg(null);
    if (!canModifyUserPlan(actorEmail, email)) {
      setErrorMsg(dict.admin.errRootSelfOnly);
      return;
    }
    const matchedUser = (data?.users ?? []).find((u) => u.email === email);
    setBusyKey(`revoke:${email}`);
    try {
      await revokePlanGrantByEmail(currentUser, email, matchedUser?.uid);
      if (email === actorEmail) {
        onOwnPlanUpdated?.(PLAN_LIMITS.free);
      }
      setToastMsg(formatMsg(dict.admin.grantRevokedToast, { email }));
      await loadDashboard();
    } catch {
      setErrorMsg(dict.admin.errGeneric);
    } finally {
      setBusyKey(null);
    }
  };

  const handleInspectQuota = async (targetUid: string) => {
    setLoadingQuotaUid(targetUid);
    setErrorMsg(null);
    try {
      const detail = await fetchAdminUserQuotaDetail(targetUid);
      setQuotaMap((prev) => ({ ...prev, [targetUid]: detail }));
    } catch {
      setErrorMsg(dict.admin.errGeneric);
    } finally {
      setLoadingQuotaUid(null);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setToastMsg(null);
    const email = normalizeEmail(newAdminEmail);
    if (!isValidEmailAddress(email)) {
      setErrorMsg(dict.admin.errInvalidEmail);
      return;
    }

    setBusyKey('form-add-admin');
    try {
      await addAdminEmail(currentUser, email, newAdminNote);
      setNewAdminEmail('');
      setNewAdminNote('');
      setToastMsg(formatMsg(dict.admin.adminAddedToast, { email }));
      await loadDashboard();
    } catch {
      setErrorMsg(dict.admin.errGeneric);
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveAdmin = async (email: string) => {
    setErrorMsg(null);
    setToastMsg(null);
    if (isRootAdminEmail(email)) {
      setErrorMsg(dict.admin.errRootCannotRemove);
      return;
    }

    setBusyKey(`rm-admin:${email}`);
    try {
      await removeAdminEmail(currentUser, email);
      setToastMsg(formatMsg(dict.admin.adminRemovedToast, { email }));
      await loadDashboard();
    } catch {
      setErrorMsg(dict.admin.errGeneric);
    } finally {
      setBusyKey(null);
    }
  };

  const formatAuditAction = (action: AdminAuditAction): string => {
    if (action === 'add_admin') return dict.admin.actionAddAdmin;
    if (action === 'remove_admin') return dict.admin.actionRemoveAdmin;
    if (action === 'revoke_plan_grant') return dict.admin.actionRevokeGrant;
    if (action === 'create_promo_code') return 'Criar promo';
    if (action === 'update_promo_code') return 'Atualizar promo';
    if (action === 'delete_promo_code') return 'Excluir promo';
    if (action === 'refund_pix_order') return 'Reembolso Pix';
    return dict.admin.actionSetPlan;
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <section className="rounded-2xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 md:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--thl-accent-soft)] border border-[var(--thl-accent)]/30 text-[11px] font-semibold text-[var(--thl-accent)]">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{dict.admin.badgeProtected}</span>
          </div>
          <h1 className="font-display text-xl md:text-2xl font-bold text-[var(--thl-text)]">
            {dict.admin.pageTitle}
          </h1>
          <p className="text-xs md:text-sm text-[var(--thl-text-muted)] max-w-2xl">
            {dict.admin.pageSubtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadDashboard()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-semibold text-[var(--thl-text)] cursor-pointer disabled:opacity-60 shrink-0"
        >
          <RefreshCw
            className={`w-4 h-4 text-[var(--thl-accent)] ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{dict.admin.refreshBtn}</span>
        </button>
      </section>

      {/* Alerts */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-4 py-3 flex items-center gap-2.5 text-xs md:text-sm text-rose-300"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {toastMsg && (
        <div
          role="status"
          className="rounded-xl bg-emerald-500/10 border border-emerald-500/40 px-4 py-3 flex items-center gap-2.5 text-xs md:text-sm text-emerald-300"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--thl-text-muted)]">
            <span>{dict.admin.kpiAdmins}</span>
            <ShieldCheck className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums text-[var(--thl-text)] mt-1">
            {data ? data.admins.length : '—'}
          </p>
          <span className="text-[11px] text-[var(--thl-text-muted)]">
            {formatMsg(dict.admin.kpiAdminsSub, { root: rootAdminsCount || 2 })}
          </span>
        </div>

        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--thl-text-muted)]">
            <span>{dict.admin.kpiUsers}</span>
            <Users className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums text-[var(--thl-text)] mt-1">
            {data ? data.users.length : '—'}
          </p>
        </div>

        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--thl-text-muted)]">
            <span>{dict.admin.kpiPaidUsers}</span>
            <Crown className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums text-[var(--thl-accent)] mt-1">
            {data ? paidUsersCount : '—'}
          </p>
        </div>

        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--thl-text-muted)]">
            <span>{dict.admin.kpiGrants}</span>
            <Sparkles className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums text-[var(--thl-text)] mt-1">
            {data ? data.planGrants.length : '—'}
          </p>
        </div>
      </section>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label={dict.admin.pageTitle}
        className="flex flex-wrap items-center gap-2 border-b border-[var(--thl-border)] pb-3"
      >
        {(
          [
            { id: 'users' as const, label: dict.admin.tabUsers, Icon: Users },
            { id: 'pix' as const, label: 'Pagamentos Pix', Icon: QrCode },
            { id: 'tickets' as const, label: 'Tickets', Icon: LifeBuoy },
            { id: 'promos' as const, label: 'Promoções', Icon: Gift },
            { id: 'admins' as const, label: dict.admin.tabAdmins, Icon: ShieldCheck },
            { id: 'audit' as const, label: dict.admin.tabAudit, Icon: History },
            { id: 'github' as const, label: dict.admin.tabGithub, Icon: FolderGit2 },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-2 min-h-[42px] px-4 rounded-lg text-xs md:text-sm font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)]'
                  : 'bg-[var(--thl-card)] border border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {loading && !data ? (
        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-8 text-center text-sm text-[var(--thl-text-muted)]">
          {dict.admin.loadingLabel}
        </div>
      ) : activeTab === 'users' ? (
        <div className="flex flex-col gap-6">
          {/* Set Tier by Email Form */}
          <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-4">
            <div>
              <h2 className="font-display text-base md:text-lg font-semibold text-[var(--thl-text)]">
                {dict.admin.setPlanTitle}
              </h2>
              <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                {dict.admin.setPlanSubtitle}
              </p>
            </div>

            <form
              onSubmit={(e) => void handleSetPlanByEmail(e)}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-4">
                <label
                  htmlFor="admin-plan-email-input"
                  className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
                >
                  E-mail
                </label>
                <input
                  id="admin-plan-email-input"
                  type="email"
                  required
                  placeholder={dict.admin.emailPlaceholder}
                  value={planEmailInput}
                  onChange={(e) => setPlanEmailInput(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                />
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="admin-plan-tier-select"
                  className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
                >
                  {dict.admin.levelLabel}
                </label>
                <select
                  id="admin-plan-tier-select"
                  value={planTierInput}
                  onChange={(e) => setPlanTierInput(e.target.value as PlanTier)}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] cursor-pointer"
                >
                  {PLAN_TIER_ORDER.map((t) => (
                    <option key={t} value={t}>
                      {tierLabel(t)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="admin-plan-duration-select"
                  className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
                >
                  Duração
                </label>
                <select
                  id="admin-plan-duration-select"
                  value={planDurationInput}
                  onChange={(e) => setPlanDurationInput(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] cursor-pointer"
                >
                  <option value="lifetime">Sem vencimento</option>
                  <option value="7">7 dias</option>
                  <option value="30">30 dias</option>
                  <option value="90">90 dias</option>
                  <option value="365">365 dias</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="admin-plan-note-input"
                  className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
                >
                  Note
                </label>
                <input
                  id="admin-plan-note-input"
                  type="text"
                  maxLength={160}
                  placeholder={dict.admin.notePlaceholder}
                  value={planNoteInput}
                  onChange={(e) => setPlanNoteInput(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={
                    busyKey === 'form-set-plan' || isPlanInputBlockedRoot
                  }
                  className="w-full min-h-[42px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
                >
                  {busyKey === 'form-set-plan'
                    ? dict.admin.savingBtn
                    : dict.admin.applyPlanBtn}
                </button>
              </div>
            </form>

            {isPlanInputBlockedRoot && (
              <p className="text-xs text-amber-400 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{dict.admin.errRootSelfOnly}</span>
              </p>
            )}
          </section>

          {/* Registered Users Table */}
          <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-display text-base md:text-lg font-semibold text-[var(--thl-text)]">
                {dict.admin.usersTableTitle}
              </h2>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[var(--thl-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label={dict.admin.searchUsersPlaceholder}
                    placeholder={dict.admin.searchUsersPlaceholder}
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    className="w-full sm:w-56 min-h-[38px] pl-9 pr-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                  />
                </div>

                <select
                  aria-label={dict.admin.filterAllTiers}
                  value={tierFilter}
                  onChange={(e) =>
                    setTierFilter(e.target.value as 'all' | PlanTier)
                  }
                  className="min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] cursor-pointer"
                >
                  <option value="all">{dict.admin.filterAllTiers}</option>
                  {PLAN_TIER_ORDER.map((t) => (
                    <option key={t} value={t}>
                      {tierLabel(t)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredUsers.length === 0 ? (
              <p className="text-xs text-[var(--thl-text-muted)] py-4 text-center">
                {dict.admin.emptyUsers}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--thl-border)] text-[var(--thl-text-muted)]">
                      <th className="py-2.5 pr-3 font-medium">{dict.admin.colUser}</th>
                      <th className="py-2.5 px-3 font-medium">{dict.admin.colRole}</th>
                      <th className="py-2.5 px-3 font-medium">{dict.admin.colPlan}</th>
                      <th className="py-2.5 pl-3 font-medium text-right">
                        {dict.admin.colQuota}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--thl-border)]">
                    {filteredUsers.map((u) => {
                      const canEditThisUser = canModifyUserPlan(actorEmail, u.email);
                      const quota = quotaMap[u.uid];
                      return (
                        <tr key={u.uid} className="align-middle">
                          <td className="py-3 pr-3">
                            <div className="font-medium text-[var(--thl-text)]">
                              {u.displayName || u.email}
                            </div>
                            <div className="text-[11px] text-[var(--thl-text-muted)] font-mono">
                              {u.email}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {u.isRootAdmin ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--thl-accent-soft)] text-[var(--thl-accent)] font-semibold">
                                <Lock className="w-3 h-3" aria-hidden="true" />
                                {dict.admin.roleRootAdmin}
                              </span>
                            ) : u.isAdmin ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">
                                <UserCheck className="w-3 h-3" aria-hidden="true" />
                                {dict.admin.roleAdmin}
                              </span>
                            ) : (
                              <span className="text-[var(--thl-text-muted)]">
                                {dict.admin.roleUser}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <select
                                aria-label={`${dict.admin.colPlan} ${u.email}`}
                                value={u.tier}
                                disabled={
                                  !canEditThisUser || busyKey === `tier:${u.email}`
                                }
                                onChange={(e) =>
                                  void handleChangeExistingUserTier(
                                    u.email,
                                    u.uid,
                                    e.target.value as PlanTier,
                                  )
                                }
                                className="min-h-[34px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] disabled:opacity-55 cursor-pointer"
                              >
                                {PLAN_TIER_ORDER.map((t) => (
                                  <option key={t} value={t}>
                                    {tierLabel(t)}
                                  </option>
                                ))}
                              </select>
                              {!canEditThisUser && (
                                <span
                                  title={dict.admin.errRootSelfOnly}
                                  className="inline-flex items-center gap-1 text-[11px] text-amber-400"
                                >
                                  <Lock className="w-3 h-3" aria-hidden="true" />
                                  {dict.admin.selfOnlyLockHint}
                                </span>
                              )}
                              {u.expiresAtMs && (
                                <span className="font-mono text-[10px] text-[var(--thl-text-muted)]">
                                  {formatExpirationDate(u.expiresAtMs, locale)}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 pl-3 text-right whitespace-nowrap">
                            {quota ? (
                              <span className="font-mono text-[11px] text-[var(--thl-text-muted)]">
                                {formatMsg(dict.admin.quotaDetailText, {
                                  chars: quota.charactersCount,
                                  sims: quota.simulationsTotal,
                                  sup: quota.simulationsByTool.supplies,
                                  cmb: quota.simulationsByTool.combat,
                                  hnt: quota.simulationsByTool.hunt,
                                  rep: quota.simulationsByTool.reports,
                                })}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={loadingQuotaUid === u.uid}
                                onClick={() => void handleInspectQuota(u.uid)}
                                className="min-h-[32px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
                              >
                                {loadingQuotaUid === u.uid
                                  ? dict.admin.inspectingLabel
                                  : dict.admin.inspectQuotaBtn}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Email Grants Summary */}
          <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-[var(--thl-text)]">
              {dict.admin.grantsTitle}
            </h2>
            {(data?.planGrants ?? []).length === 0 ? (
              <p className="text-xs text-[var(--thl-text-muted)]">
                {dict.admin.grantsEmpty}
              </p>
            ) : (
              <div className="divide-y divide-[var(--thl-border)]">
                {data?.planGrants.map((g) => {
                  const canEdit = canModifyUserPlan(actorEmail, g.email);
                  return (
                    <div
                      key={g.email}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-medium text-[var(--thl-text)]">
                          {g.email}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[var(--thl-accent-soft)] text-[var(--thl-accent)] font-semibold">
                          {tierLabel(g.tier)}
                        </span>
                        {g.expiresAtMs && (
                          <span className="font-mono text-[11px] text-[var(--thl-text-muted)]">
                            até {formatExpirationDate(g.expiresAtMs, locale)}
                          </span>
                        )}
                        {g.note && (
                          <span className="text-[var(--thl-text-muted)]">
                            · {g.note}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {canEdit ? (
                          <button
                            type="button"
                            disabled={busyKey === `revoke:${g.email}`}
                            onClick={() => void handleRevokeGrant(g.email)}
                            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-rose-400 text-[11px] font-medium text-rose-300 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{dict.admin.revokeGrantBtn}</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-amber-400">
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            {dict.admin.selfOnlyLockHint}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : activeTab === 'pix' ? (
        <AdminPixOrdersTab
          currentUser={currentUser}
          onPlanActivated={loadDashboard}
          onToast={(msg) => {
            setErrorMsg(null);
            setToastMsg(msg);
          }}
          onError={(msg) => {
            setToastMsg(null);
            setErrorMsg(msg);
          }}
          onPrefillGrant={({ email, tier, durationDays, orderId }) => {
            if (email) setPlanEmailInput(email);
            setPlanTierInput(tier);
            setPlanDurationInput(String(durationDays));
            setPlanNoteInput(`Pix MP ${orderId}`);
            setActiveTab('users');
            setErrorMsg(null);
            setToastMsg(
              `Formulário preenchido com ${tier.toUpperCase()} (${durationDays}d) · ${orderId}. Confira o e-mail e clique para salvar.`,
            );
          }}
        />
      ) : activeTab === 'tickets' ? (
        <AdminSupportTicketsTab
          currentUser={currentUser}
          onToast={(msg) => {
            setErrorMsg(null);
            setToastMsg(msg);
          }}
          onError={(msg) => {
            setToastMsg(null);
            setErrorMsg(msg);
          }}
        />
      ) : activeTab === 'promos' ? (
        <AdminPromoCodesTab
          currentUser={currentUser}
          promoCodes={data?.promoCodes ?? []}
          onRefresh={loadDashboard}
          onToast={(msg) => {
            setErrorMsg(null);
            setToastMsg(msg);
          }}
          onError={(msg) => {
            setToastMsg(null);
            setErrorMsg(msg);
          }}
        />
      ) : activeTab === 'admins' ? (
        <div className="flex flex-col gap-6">
          {/* Add Admin Form */}
          <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-4">
            <div>
              <h2 className="font-display text-base md:text-lg font-semibold text-[var(--thl-text)]">
                {dict.admin.addAdminTitle}
              </h2>
              <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                {dict.admin.addAdminSubtitle}
              </p>
            </div>

            <form
              onSubmit={(e) => void handleAddAdmin(e)}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-5">
                <label
                  htmlFor="admin-add-email-input"
                  className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
                >
                  E-mail
                </label>
                <input
                  id="admin-add-email-input"
                  type="email"
                  required
                  placeholder={dict.admin.emailPlaceholder}
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                />
              </div>

              <div className="md:col-span-5">
                <label
                  htmlFor="admin-add-note-input"
                  className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
                >
                  Note
                </label>
                <input
                  id="admin-add-note-input"
                  type="text"
                  maxLength={160}
                  placeholder={dict.admin.notePlaceholder}
                  value={newAdminNote}
                  onChange={(e) => setNewAdminNote(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={busyKey === 'form-add-admin'}
                  className="w-full min-h-[42px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>{dict.admin.addAdminBtn}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Authorized Admins List */}
          <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-[var(--thl-text)]">
              {dict.admin.adminsListTitle}
            </h2>

            <div className="divide-y divide-[var(--thl-border)]">
              {(data?.admins ?? []).map((adm) => (
                <div
                  key={adm.email}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-[var(--thl-text)]">
                        {adm.email}
                      </span>
                      {adm.isRoot ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--thl-accent-soft)] text-[var(--thl-accent)] font-semibold text-[11px]">
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          {dict.admin.rootImmutableTag}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold text-[11px]">
                          <UserCheck className="w-3 h-3" aria-hidden="true" />
                          {dict.admin.roleAdmin}
                        </span>
                      )}
                    </div>
                    {!adm.isRoot && (
                      <p className="text-[11px] text-[var(--thl-text-muted)]">
                        {formatMsg(dict.admin.addedByLabel, {
                          actor: adm.addedBy || '—',
                        })}
                        {adm.note ? ` · ${adm.note}` : ''}
                      </p>
                    )}
                  </div>

                  {!adm.isRoot && (
                    <button
                      type="button"
                      disabled={busyKey === `rm-admin:${adm.email}`}
                      onClick={() => void handleRemoveAdmin(adm.email)}
                      className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-rose-400 text-xs font-medium text-rose-300 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{dict.admin.removeAdminBtn}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : activeTab === 'audit' ? (
        <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-3">
          <h2 className="font-display text-base font-semibold text-[var(--thl-text)]">
            {dict.admin.auditTitle}
          </h2>

          {(data?.auditLogs ?? []).length === 0 ? (
            <p className="text-xs text-[var(--thl-text-muted)]">
              {dict.admin.auditEmpty}
            </p>
          ) : (
            <div className="divide-y divide-[var(--thl-border)]">
              {data?.auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] font-semibold text-[var(--thl-accent)]">
                        {formatAuditAction(log.action)}
                      </span>
                      <span className="font-mono text-[var(--thl-text)]">
                        {log.targetEmail}
                      </span>
                      <span className="text-[var(--thl-text-muted)]">
                        ({log.details})
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--thl-text-muted)]">
                      {log.actorEmail}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--thl-text-muted)] shrink-0">
                    {log.createdAtMs
                      ? new Date(log.createdAtMs).toLocaleString(locale)
                      : '—'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <GitHubSyncTab currentUser={currentUser} />
      )}
    </div>
  );
}
