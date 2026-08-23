'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { applyListControls, uniqueOptions, useListControls } from '@/lib/listControls';
import { api, Announcement, ServerNotRespondingError } from '@/lib/api';
import { ControlPanel, ListView } from '@/components/ui';

export default function AnnouncementsPage() {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';
  const { search, setSearch, filters, setFilter, groupBy, setGroupBy } = useListControls();

  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listAnnouncements(50);
      setItems(res.announcements);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  const titleOf = (a: Announcement) =>
    locale === 'ar' && a.title_ar ? a.title_ar : a.title_en;

  const records = useMemo(
    () =>
      applyListControls(items, {
        search,
        getSearchText: (a) =>
          `${a.title_en} ${a.title_ar || ''} ${a.body_en} ${a.body_ar || ''} ${a.audience}`,
        filters,
        getFilterValue: (a, key) => (key === 'audience' ? a.audience : ''),
      }),
    [filters, items, search],
  );

  return (
    <div className="space-y-6">
      <ControlPanel
        title={t('announcements.title')}
        createHref="/announcements/new"
        canCreate={isAdmin}
        search={search}
        onSearchChange={setSearch}
        filters={[
          {
            key: 'audience',
            label: t('announcements.audience'),
            options: uniqueOptions(items, (a) => a.audience),
          },
        ]}
        activeFilters={filters}
        onFilterChange={setFilter}
        groupByOptions={[{ value: 'audience', label: t('announcements.audience') }]}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
      />

      <ListView
        records={records}
        loading={loading}
        emptyMessage={t('announcements.empty')}
        getRowId={(a) => a.id}
        onRowClick={(a) => router.push(`/announcements/${a.id}`)}
        groupBy={groupBy}
        getGroupValue={(a) => a.audience}
        columns={[
          {
            key: 'title',
            header: t('announcements.titleEn'),
            className: 'font-medium',
            render: (a) => titleOf(a),
          },
          { key: 'audience', header: t('announcements.audience') },
          {
            key: 'published_at',
            header: t('announcements.publishedAt'),
            render: (a) => a.published_at?.slice(0, 10) || '—',
          },
        ]}
      />
    </div>
  );
}
