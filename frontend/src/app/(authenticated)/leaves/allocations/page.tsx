'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { applyListControls, uniqueOptions, useListControls } from '@/lib/listControls';
import { LeaveAllocation, LeaveType, ServerNotRespondingError, api } from '@/lib/api';
import { Badge, Button, ControlPanel, ListView } from '@/components/ui';

function statusLabel(status: string, t: (k: never) => string) {
  const map: Record<string, string> = {
    draft: 'leaves.stateDraft',
    confirm: 'leaves.stateConfirm',
    validate: 'leaves.stateValidate',
    refuse: 'leaves.stateRefuse',
    cancel: 'leaves.stateCancel',
    pending: 'leaves.stateConfirm',
    approved: 'leaves.stateValidate',
    refused: 'leaves.stateRefuse',
    cancelled: 'leaves.stateCancel',
  };
  return t((map[status] || 'common.status') as never);
}

function statusVariant(s: string) {
  if (s === 'validate' || s === 'approved') return 'success' as const;
  if (s === 'confirm' || s === 'pending' || s === 'draft') return 'warning' as const;
  if (s === 'refuse' || s === 'refused' || s === 'cancel' || s === 'cancelled')
    return 'danger' as const;
  return 'default' as const;
}

export default function AllocationsPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin =
    user?.role === 'admin' || user?.role === 'manager' || Boolean(user?.is_superuser);
  const { search, setSearch, filters, setFilter, groupBy, setGroupBy } = useListControls();

  const [allocations, setAllocations] = useState<LeaveAllocation[]>([]);
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const requestableTypes = useMemo(
    () => types.filter((lt) => lt.is_active !== false && lt.allow_employee_allocation_request),
    [types],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [allocRes, typeRes] = await Promise.all([
        api.listAllocations(),
        api.listLeaveTypes(true),
      ]);
      setAllocations(allocRes.allocations);
      setTypes(typeRes.leave_types);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
      else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  const runAccruals = async () => {
    setMessage('');
    try {
      const res = await api.runAccruals();
      setMessage(
        `Accruals posted: ${res.total_posted} period(s) across ${res.allocations_processed} allocation(s)`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const runCarryOver = async () => {
    const year = new Date().getFullYear();
    setMessage('');
    try {
      const res = await api.runCarryOver(year - 1, year);
      setMessage(`Carry-over total: ${res.total_carried} day(s)`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const records = useMemo(
    () =>
      applyListControls(allocations, {
        search,
        getSearchText: (a) =>
          `${a.employee_name || ''} ${a.leave_type_name || ''} ${a.allocation_type} ${a.status}`,
        filters,
        getFilterValue: (a, key) => {
          if (key === 'status') return a.status;
          if (key === 'type') return a.allocation_type;
          return '';
        },
      }),
    [allocations, filters, search],
  );

  return (
    <div className="space-y-6">
      <ControlPanel
        title={t('leaves.allocationsTitle')}
        description={t('leaves.allocationsDesc')}
        createHref={isAdmin ? '/leaves/allocations/new' : '/leaves/allocations/request'}
        canCreate={isAdmin || requestableTypes.length > 0}
        extraActions={
          isAdmin ? (
            <>
              <Button size="sm" variant="secondary" onClick={runAccruals}>
                {t('leaves.runAccruals')}
              </Button>
              <Button size="sm" variant="secondary" onClick={runCarryOver}>
                {t('leaves.runCarryOver')}
              </Button>
              {requestableTypes.length > 0 && (
                <Link href="/leaves/allocations/request">
                  <Button size="sm" variant="secondary">
                    {t('leaves.requestAllocation')}
                  </Button>
                </Link>
              )}
            </>
          ) : undefined
        }
        search={search}
        onSearchChange={setSearch}
        filters={[
          {
            key: 'status',
            label: t('common.status'),
            options: uniqueOptions(allocations, (a) => a.status, (v) => statusLabel(v, t)),
          },
          {
            key: 'type',
            label: t('leaves.allocationType'),
            options: uniqueOptions(allocations, (a) => a.allocation_type, (v) =>
              v === 'accrual' ? t('leaves.accrual') : t('leaves.regular'),
            ),
          },
        ]}
        activeFilters={filters}
        onFilterChange={setFilter}
        groupByOptions={[
          { value: 'status', label: t('common.status') },
          { value: 'leave_type', label: t('leaves.leaveType') },
          { value: 'type', label: t('leaves.allocationType') },
        ]}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
      />

      {message && (
        <div className="p-3 rounded-lg bg-success/10 text-success text-sm">{message}</div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
      )}
      {!isAdmin && requestableTypes.length === 0 && !loading && (
        <div className="p-3 rounded-lg bg-background-secondary text-foreground-muted text-sm">
          {t('leaves.noRequestableTypes')}
        </div>
      )}

      <ListView
        records={records}
        loading={loading}
        emptyMessage={t('leaves.emptyAllocations')}
        getRowId={(a) => a.id}
        onRowClick={(a) => router.push(`/leaves/allocations/${a.id}`)}
        groupBy={groupBy}
        getGroupValue={(a, key) => {
          if (key === 'leave_type') return a.leave_type_name || '—';
          if (key === 'type') return a.allocation_type;
          return a.status;
        }}
        getGroupLabel={(value, key) => {
          if (key === 'status') return statusLabel(value, t);
          if (key === 'type') {
            return value === 'accrual' ? t('leaves.accrual') : t('leaves.regular');
          }
          return value;
        }}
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
          {
            key: 'allocation_type',
            header: t('leaves.allocationType'),
            render: (a: LeaveAllocation) =>
              a.allocation_type === 'accrual'
                ? `${t('leaves.accrual')}${a.accrual_plan_name ? ` · ${a.accrual_plan_name}` : ''}`
                : `${t('leaves.regular')} (${a.number_of_days})`,
          },
          { key: 'start_date', header: t('leaves.startDate') },
          {
            key: 'status',
            header: t('common.status'),
            render: (a: LeaveAllocation) => (
              <Badge variant={statusVariant(a.status)} size="sm">
                {statusLabel(a.status, t)}
              </Badge>
            ),
          },
        ]}
      />
    </div>
  );
}
