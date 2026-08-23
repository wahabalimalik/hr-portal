'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { applyListControls, uniqueOptions, useListControls } from '@/lib/listControls';
import { api, LeaveBalance, LeaveRequest, ServerNotRespondingError } from '@/lib/api';
import { Badge, Card, ControlPanel, Input, ListView } from '@/components/ui';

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
  const { search, setSearch, filters, setFilter, groupBy, setGroupBy } = useListControls();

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

  const records = useMemo(
    () =>
      applyListControls(requests, {
        search,
        getSearchText: (r) =>
          `${r.employee_name} ${r.leave_type_name} ${r.status} ${r.from_date} ${r.to_date}`,
        filters,
        getFilterValue: (r, key) => {
          if (key === 'status') return r.status;
          if (key === 'leave_type') return r.leave_type_name;
          return '';
        },
      }),
    [filters, requests, search],
  );

  return (
    <div className="space-y-6">
      <ControlPanel
        title={isAdmin ? t('leaves.allLeaves') : t('leaves.myLeaves')}
        createHref="/leaves/new"
        search={search}
        onSearchChange={setSearch}
        filters={[
          {
            key: 'status',
            label: t('leaves.status'),
            options: uniqueOptions(requests, (r) => r.status, (v) =>
              t(`leaves.${v}` as never),
            ),
          },
          {
            key: 'leave_type',
            label: t('leaves.leaveType'),
            options: uniqueOptions(requests, (r) => r.leave_type_name),
          },
        ]}
        activeFilters={filters}
        onFilterChange={setFilter}
        groupByOptions={[
          { value: 'status', label: t('leaves.status') },
          { value: 'leave_type', label: t('leaves.leaveType') },
          ...(isAdmin ? [{ value: 'employee', label: t('employees.fullName') }] : []),
        ]}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
      />

      {balances.length > 0 && (
        <Card>
          <div className="flex items-start justify-between flex-wrap gap-3 mb-4">
            <h3 className="text-lg font-semibold text-foreground">{t('leaves.balances')}</h3>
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
                  <div className="text-sm font-medium text-foreground">{b.leave_type_name}</div>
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

      <ListView
        records={records}
        loading={loading}
        emptyMessage={t('leaves.empty')}
        getRowId={(r) => r.id}
        onRowClick={(r) => router.push(`/leaves/${r.id}`)}
        groupBy={groupBy}
        getGroupValue={(r, key) => {
          if (key === 'leave_type') return r.leave_type_name;
          if (key === 'employee') return r.employee_name;
          return r.status;
        }}
        getGroupLabel={(value, key) =>
          key === 'status' ? t(`leaves.${value}` as never) : value
        }
        columns={[
          ...(isAdmin
            ? [
                {
                  key: 'employee_name',
                  header: t('employees.fullName'),
                  className: 'font-medium',
                },
              ]
            : []),
          { key: 'leave_type_name', header: t('leaves.leaveType') },
          { key: 'from_date', header: t('leaves.fromDate') },
          { key: 'to_date', header: t('leaves.toDate') },
          { key: 'days', header: t('leaves.days'), className: 'font-mono' },
          {
            key: 'status',
            header: t('leaves.status'),
            render: (r: LeaveRequest) => (
              <Badge variant={statusVariant[r.status] || 'default'} size="sm">
                {t(`leaves.${r.status}` as never)}
              </Badge>
            ),
          },
        ]}
      />
    </div>
  );
}
