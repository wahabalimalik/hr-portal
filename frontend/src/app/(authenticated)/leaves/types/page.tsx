'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { applyListControls, useListControls } from '@/lib/listControls';
import { LeaveType, ServerNotRespondingError, api } from '@/lib/api';
import { Badge, ControlPanel, ListView } from '@/components/ui';

export default function TimeOffTypesPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { search, setSearch, filters, setFilter, groupBy, setGroupBy } = useListControls();
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listLeaveTypes();
      setTypes(res.leave_types);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  const records = useMemo(
    () =>
      applyListControls(types, {
        search,
        getSearchText: (lt) => `${lt.name_en} ${lt.name_ar || ''} ${lt.request_approval || ''}`,
        filters,
        getFilterValue: (lt, key) => {
          if (key === 'status') return lt.is_active === false ? 'inactive' : 'active';
          if (key === 'allocation') return lt.requires_allocation ? 'yes' : 'no';
          return '';
        },
      }),
    [filters, search, types],
  );

  return (
    <div className="space-y-6">
      <ControlPanel
        title={t('leaves.typesTitle')}
        description={t('leaves.typesDesc')}
        createHref="/leaves/types/new"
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
            key: 'allocation',
            label: t('leaves.requiresAllocation'),
            options: [
              { value: 'yes', label: t('common.yes') },
              { value: 'no', label: t('common.no') },
            ],
          },
        ]}
        activeFilters={filters}
        onFilterChange={setFilter}
        groupByOptions={[
          { value: 'status', label: t('common.status') },
          { value: 'request_approval', label: t('leaves.requestApproval') },
        ]}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
      />

      <ListView
        records={records}
        loading={loading}
        emptyMessage={t('leaves.emptyTypes')}
        getRowId={(lt) => lt.id}
        onRowClick={(lt) => router.push(`/leaves/types/${lt.id}`)}
        groupBy={groupBy}
        getGroupValue={(lt, key) =>
          key === 'status'
            ? lt.is_active === false
              ? 'inactive'
              : 'active'
            : lt.request_approval || '—'
        }
        getGroupLabel={(value, key) => {
          if (key === 'status') {
            return value === 'active' ? t('leaves.isActive') : t('settings.inactive');
          }
          return value;
        }}
        columns={[
          {
            key: 'name',
            header: t('leaves.leaveType'),
            render: (lt) => (
              <span>
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full me-2"
                  style={{ backgroundColor: lt.color }}
                />
                {lt.name_en}
              </span>
            ),
          },
          {
            key: 'requires_allocation',
            header: t('leaves.requiresAllocation'),
            render: (lt) => (lt.requires_allocation ? t('common.yes') : t('common.no')),
          },
          {
            key: 'request_approval',
            header: t('leaves.requestApproval'),
            className: 'font-mono text-xs',
            render: (lt) => lt.request_approval || '—',
          },
          {
            key: 'status',
            header: t('common.status'),
            render: (lt) => (
              <Badge variant={lt.is_active ? 'success' : 'danger'} size="sm">
                {lt.is_active ? t('leaves.isActive') : t('settings.inactive')}
              </Badge>
            ),
          },
        ]}
      />
    </div>
  );
}
