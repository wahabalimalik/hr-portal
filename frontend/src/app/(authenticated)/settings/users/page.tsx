'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { applyListControls, uniqueOptions, useListControls } from '@/lib/listControls';
import { HRUser, ServerNotRespondingError, api } from '@/lib/api';
import { Badge, ControlPanel, ListView } from '@/components/ui';

export default function SettingsUsersPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { search, setSearch, filters, setFilter, groupBy, setGroupBy } = useListControls();
  const [users, setUsers] = useState<HRUser[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listUsers();
      setUsers(res.users);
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
      applyListControls(users, {
        search,
        getSearchText: (user) =>
          `${user.name} ${user.email} ${user.employee_code} ${user.role}`,
        filters,
        getFilterValue: (user, key) => {
          if (key === 'role') return user.role;
          if (key === 'status') return user.is_active ? 'active' : 'inactive';
          return '';
        },
      }),
    [filters, search, users],
  );

  return (
    <div className="space-y-6">
      <ControlPanel
        title={t('settings.usersTitle')}
        description={t('settings.usersDesc')}
        createHref="/settings/users/new"
        search={search}
        onSearchChange={setSearch}
        filters={[
          {
            key: 'role',
            label: t('settings.role'),
            options: uniqueOptions(users, (user) => user.role),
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
          { value: 'role', label: t('settings.role') },
          { value: 'status', label: t('common.status') },
        ]}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
      />

      <ListView
        records={records}
        loading={loading}
        emptyMessage={t('settings.emptyUsers')}
        getRowId={(user) => user.id}
        onRowClick={(user) => router.push(`/settings/users/${user.id}`)}
        groupBy={groupBy}
        getGroupValue={(user, key) =>
          key === 'status' ? (user.is_active ? 'active' : 'inactive') : user.role
        }
        getGroupLabel={(value, key) => {
          if (key === 'status') {
            return value === 'active' ? t('settings.active') : t('settings.inactive');
          }
          return value;
        }}
        columns={[
          { key: 'employee_code', header: t('auth.employeeCode') },
          {
            key: 'name',
            header: t('employees.fullName'),
            render: (user) => (
              <span className="font-medium">
                {user.name}
                {user.is_superuser && (
                  <Badge variant="warning" size="sm" className="ms-2">
                    {t('settings.superuser')}
                  </Badge>
                )}
              </span>
            ),
          },
          {
            key: 'email',
            header: t('employees.email'),
            className: 'text-foreground-muted',
          },
          { key: 'role', header: t('settings.role') },
          {
            key: 'status',
            header: t('common.status'),
            render: (user) => (
              <div className="flex flex-wrap gap-1">
                <Badge variant={user.is_active ? 'success' : 'danger'} size="sm">
                  {user.is_active ? t('settings.active') : t('settings.inactive')}
                </Badge>
                <Badge variant={user.is_activated ? 'success' : 'warning'} size="sm">
                  {user.is_activated
                    ? t('settings.activated')
                    : t('settings.pendingActivation')}
                </Badge>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
