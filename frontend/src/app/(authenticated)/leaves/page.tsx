'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, LeaveBalance, LeaveRequest, ServerNotRespondingError } from '@/lib/api';
import { Badge, Button, Card, Input, LoadingSpinner } from '@/components/ui';

const statusVariant: Record<
  string,
  'success' | 'warning' | 'danger' | 'default' | 'info'
> = {
  approved: 'success',
  pending: 'warning',
  rejected: 'danger',
  cancelled: 'default',
};

function defaultProjectionDate(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 3);
  return d.toISOString().slice(0, 10);
}

export default function LeavesPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';

  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [balances, setBalances] = useState<LeaveBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [asOf, setAsOf] = useState(defaultProjectionDate);
  const [projections, setProjections] = useState<
    Record<
      string,
      {
        projected_available: number;
        projected_accrual: number;
        planned_leave: number;
        current_available: number;
      }
    >
  >({});
  const [projecting, setProjecting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [reqs, bal] = await Promise.all([
        api.listLeaveRequests({ limit: 100 }),
        api.myLeaveBalances().catch(() => ({ balances: [] })),
      ]);
      setRequests(reqs.leave_requests);
      setBalances(bal.balances);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  const leaveTypeIds = useMemo(
    () => balances.map((b) => b.leave_type_id).filter(Boolean),
    [balances],
  );

  useEffect(() => {
    if (!asOf || leaveTypeIds.length === 0) {
      setProjections({});
      return;
    }
    let cancelled = false;
    setProjecting(true);
    Promise.all(
      leaveTypeIds.map(async (leaveTypeId) => {
        const res = await api.projectLeaveBalance({
          leave_type_id: leaveTypeId,
          as_of: asOf,
        });
        return [leaveTypeId, res.projection] as const;
      }),
    )
      .then((rows) => {
        if (cancelled) return;
        const next: typeof projections = {};
        for (const [id, p] of rows) {
          next[id] = {
            projected_available: p.projected_available,
            projected_accrual: p.projected_accrual,
            planned_leave: p.planned_leave,
            current_available: p.current_available,
          };
        }
        setProjections(next);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ServerNotRespondingError) router.push('/server-error');
        setProjections({});
      })
      .finally(() => {
        if (!cancelled) setProjecting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [asOf, leaveTypeIds, router]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-foreground">
          {isAdmin ? t('leaves.allLeaves') : t('leaves.myLeaves')}
        </h1>
        <Link href="/leaves/new">
          <Button>{t('leaves.requestLeave')}</Button>
        </Link>
      </div>

      {balances.length > 0 && (
        <Card>
          <div className="flex items-start justify-between flex-wrap gap-3 mb-4">
            <h3 className="text-lg font-semibold text-foreground">
              {t('leaves.balances')}
            </h3>
            <div className="w-full sm:w-56">
              <Input
                type="date"
                label={t('leaves.projectAsOf')}
                value={asOf}
                min={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setAsOf(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {balances.map((b) => {
              const proj = projections[b.leave_type_id];
              return (
                <div
                  key={b.leave_type_id}
                  className="p-3 rounded-lg bg-background-secondary border border-card-border"
                >
                  <div className="text-sm font-medium text-foreground">
                    {b.leave_type_name}
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1 text-xs text-foreground-muted">
                    <span>
                      {t('leaves.allocated')}: {b.allocated ?? 0}
                    </span>
                    <span>
                      {t('leaves.accrued')}: {b.accrued ?? 0}
                    </span>
                    <span>
                      {t('leaves.carriedOver')}: {b.carried_over ?? 0}
                    </span>
                    <span>
                      {t('leaves.taken')}: {b.taken}
                    </span>
                    <span className="text-primary font-semibold col-span-2">
                      {t('leaves.remaining')}: {b.remaining}
                    </span>
                  </div>
                  <div className="mt-3 pt-3 border-t border-card-border text-xs space-y-1">
                    {projecting && !proj ? (
                      <span className="text-foreground-muted">{t('common.loading')}</span>
                    ) : proj ? (
                      <>
                        <div className="text-foreground-muted">
                          {t('leaves.projectedAccrual')}: {proj.projected_accrual}
                        </div>
                        <div className="text-foreground-muted">
                          {t('leaves.plannedLeave')}: {proj.planned_leave}
                        </div>
                        <div className="text-primary font-semibold">
                          {t('leaves.projectedAvailable')}: {proj.projected_available}
                        </div>
                      </>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : requests.length === 0 ? (
        <Card>
          <p className="text-foreground-muted">{t('leaves.empty')}</p>
        </Card>
      ) : (
        <Card padding="none">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-card-border text-foreground-muted">
                  {isAdmin && (
                    <th className="p-3 text-start">{t('employees.fullName')}</th>
                  )}
                  <th className="p-3 text-start">{t('leaves.leaveType')}</th>
                  <th className="p-3 text-start">{t('leaves.fromDate')}</th>
                  <th className="p-3 text-start">{t('leaves.toDate')}</th>
                  <th className="p-3 text-start">{t('leaves.days')}</th>
                  <th className="p-3 text-start">{t('leaves.status')}</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => router.push(`/leaves/${r.id}`)}
                    className="border-b border-card-border last:border-b-0 cursor-pointer hover:bg-background-secondary transition-colors"
                  >
                    {isAdmin && <td className="p-3 font-medium">{r.employee_name}</td>}
                    <td className="p-3">{r.leave_type_name}</td>
                    <td className="p-3">{r.from_date}</td>
                    <td className="p-3">{r.to_date}</td>
                    <td className="p-3 font-mono">{r.days}</td>
                    <td className="p-3">
                      <Badge variant={statusVariant[r.status] || 'default'} size="sm">
                        {t(`leaves.${r.status}` as never)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
