'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { applyListControls, uniqueOptions, useListControls } from '@/lib/listControls';
import { PublicHoliday, ServerNotRespondingError, api } from '@/lib/api';
import { Badge, ControlPanel, ListView } from '@/components/ui';

export default function SettingsPublicHolidaysPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { search, setSearch, filters, setFilter, groupBy, setGroupBy } = useListControls();
  const [holidays, setHolidays] = useState<PublicHoliday[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listPublicHolidays();
      setHolidays(res.public_holidays);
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

  const yearOf = (holiday: PublicHoliday) => holiday.date?.slice(0, 4) || '';
  const monthOf = (holiday: PublicHoliday) => holiday.date?.slice(0, 7) || '';

  const records = useMemo(
    () =>
      applyListControls(holidays, {
        search,
        getSearchText: (h) => `${h.name_en} ${h.name_ar || ''} ${h.date}`,
        filters,
        getFilterValue: (h, key) => {
          if (key === 'year') return yearOf(h);
          if (key === 'status') return h.is_active ? 'active' : 'inactive';
          return '';
        },
      }),
    [filters, holidays, search],
  );

  return (
    <div className="space-y-6">
      <ControlPanel
        title={t('settings.publicHolidaysTitle')}
        description={t('settings.publicHolidaysDesc')}
        createHref="/settings/public-holidays/new"
        search={search}
        onSearchChange={setSearch}
        filters={[
          {
            key: 'year',
            label: t('leaves.year'),
            options: uniqueOptions(holidays, yearOf),
          },
          {
            key: 'status',
            label: t('common.status'),
            options: [
              { value: 'active', label: t('settings.active') },
              { value: 'inactive', label: t('settings.inactive') },
            ],
          },
        ]}
        activeFilters={filters}
        onFilterChange={setFilter}
        groupByOptions={[
          { value: 'month', label: t('settings.holidayDate') },
          { value: 'status', label: t('common.status') },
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
        emptyMessage={t('settings.emptyHolidays')}
        getRowId={(h) => h.id}
        onRowClick={(h) => router.push(`/settings/public-holidays/${h.id}`)}
        groupBy={groupBy}
        getGroupValue={(h, key) =>
          key === 'status' ? (h.is_active ? 'active' : 'inactive') : monthOf(h)
        }
        getGroupLabel={(value, key) =>
          key === 'status'
            ? value === 'active'
              ? t('settings.active')
              : t('settings.inactive')
            : value
        }
        columns={[
          { key: 'date', header: t('settings.holidayDate'), className: 'font-medium' },
          { key: 'name_en', header: t('settings.holidayNameEn') },
          {
            key: 'name_ar',
            header: t('settings.holidayNameAr'),
            render: (h) => h.name_ar || '—',
          },
          {
            key: 'status',
            header: t('common.status'),
            render: (h) => (
              <Badge variant={h.is_active ? 'success' : 'danger'} size="sm">
                {h.is_active ? t('settings.active') : t('settings.inactive')}
              </Badge>
            ),
          },
        ]}
      />
    </div>
  );
}
