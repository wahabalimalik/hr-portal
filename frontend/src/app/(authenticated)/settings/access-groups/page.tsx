'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { applyListControls, useListControls } from '@/lib/listControls';
import { AccessGroup, ServerNotRespondingError, api } from '@/lib/api';
import { Badge, ControlPanel, ListView } from '@/components/ui';

export default function SettingsAccessGroupsPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { search, setSearch, groupBy, setGroupBy } = useListControls();
  const [groups, setGroups] = useState<AccessGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listAccessGroups();
      setGroups(res.access_groups);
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
      applyListControls(groups, {
        search,
        getSearchText: (group) =>
          `${group.name} ${group.description || ''} ${group.menu_keys.join(' ')}`,
      }),
    [groups, search],
  );

  return (
    <div className="space-y-6">
      <ControlPanel
        title={t('settings.accessGroupsTitle')}
        description={t('settings.accessGroupsDesc')}
        createHref="/settings/access-groups/new"
        search={search}
        onSearchChange={setSearch}
        groupByOptions={[{ value: 'has_members', label: t('settings.members') }]}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
      />

      {error && (
        <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
      )}

      <ListView
        records={records}
        loading={loading}
        emptyMessage={t('settings.emptyGroups')}
        getRowId={(group) => group.id}
        onRowClick={(group) => router.push(`/settings/access-groups/${group.id}`)}
        groupBy={groupBy}
        getGroupValue={(group) =>
          (group.user_count ?? group.user_ids.length) > 0 ? 'members' : 'empty'
        }
        getGroupLabel={(value) =>
          value === 'members' ? t('settings.members') : t('settings.emptyGroups')
        }
        columns={[
          { key: 'name', header: t('settings.groupName'), className: 'font-medium' },
          {
            key: 'description',
            header: t('settings.groupDescription'),
            className: 'text-foreground-muted',
            render: (group) => group.description || '—',
          },
          {
            key: 'members',
            header: t('settings.members'),
            render: (group) => (
              <Badge size="sm">
                {t('settings.members')}: {group.user_count ?? group.user_ids.length}
              </Badge>
            ),
          },
          {
            key: 'menus',
            header: t('settings.menus'),
            render: (group) => (
              <Badge size="sm" variant="warning">
                {t('settings.menus')}: {group.menu_count ?? group.menu_keys.length}
              </Badge>
            ),
          },
        ]}
      />
    </div>
  );
}
