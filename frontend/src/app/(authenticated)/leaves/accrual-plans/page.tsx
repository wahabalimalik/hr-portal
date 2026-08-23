'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { applyListControls, uniqueOptions, useListControls } from '@/lib/listControls';
import { AccrualPlan, ServerNotRespondingError, api } from '@/lib/api';
import { Badge, ControlPanel, ListView } from '@/components/ui';

export default function AccrualPlansPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { search, setSearch, filters, setFilter, groupBy, setGroupBy } = useListControls();
  const [plans, setPlans] = useState<AccrualPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listAccrualPlans();
      setPlans(res.accrual_plans);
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

  const records = useMemo(
    () =>
      applyListControls(plans, {
        search,
        getSearchText: (plan) => `${plan.name} ${plan.description || ''} ${plan.accrued_gain_time}`,
        filters,
        getFilterValue: (plan, key) => {
          if (key === 'status') return plan.is_active ? 'active' : 'inactive';
          if (key === 'gain_time') return plan.accrued_gain_time;
          return '';
        },
      }),
    [filters, plans, search],
  );

  return (
    <div className="space-y-6">
      <ControlPanel
        title={t('leaves.plansTitle')}
        description={t('leaves.plansDesc')}
        createHref="/leaves/accrual-plans/new"
        search={search}
        onSearchChange={setSearch}
        filters={[
          {
            key: 'status',
            label: t('common.status'),
            options: [
              { value: 'active', label: t('leaves.isActive') },
              { value: 'inactive', label: t('settings.inactive') },
            ],
          },
          {
            key: 'gain_time',
            label: t('leaves.accruedGainTime') as string,
            options: uniqueOptions(plans, (plan) => plan.accrued_gain_time),
          },
        ]}
        activeFilters={filters}
        onFilterChange={setFilter}
        groupByOptions={[
          { value: 'status', label: t('common.status') },
          { value: 'gain_time', label: t('leaves.accruedGainTime') as string },
        ]}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
      />

      {error && (
        <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
      )}

      <ListView
        records={records}
        loading={loading}
        emptyMessage={t('leaves.emptyPlans')}
        getRowId={(plan) => plan.id}
        onRowClick={(plan) => router.push(`/leaves/accrual-plans/${plan.id}`)}
        groupBy={groupBy}
        getGroupValue={(plan, key) =>
          key === 'status' ? (plan.is_active ? 'active' : 'inactive') : plan.accrued_gain_time
        }
        getGroupLabel={(value, key) =>
          key === 'status'
            ? value === 'active'
              ? t('leaves.isActive')
              : t('settings.inactive')
            : value
        }
        columns={[
          { key: 'name', header: t('leaves.plansTitle'), className: 'font-medium' },
          {
            key: 'description',
            header: t('settings.groupDescription'),
            className: 'text-foreground-muted',
            render: (plan) => plan.description || '—',
          },
          {
            key: 'gain_time',
            header: t('leaves.accruedGainTime') as string,
            render: (plan) => <Badge size="sm">{plan.accrued_gain_time}</Badge>,
          },
          {
            key: 'milestones',
            header: t('leaves.milestones'),
            render: (plan) => plan.milestone_count ?? plan.milestones.length,
          },
          {
            key: 'status',
            header: t('common.status'),
            render: (plan) => (
              <Badge variant={plan.is_active ? 'success' : 'danger'} size="sm">
                {plan.is_active ? t('leaves.isActive') : t('settings.inactive')}
              </Badge>
            ),
          },
        ]}
      />
    </div>
  );
}
