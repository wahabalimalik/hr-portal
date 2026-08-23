'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { applyListControls, uniqueOptions, useListControls } from '@/lib/listControls';
import { Employee, ServerNotRespondingError, api } from '@/lib/api';
import { Badge, ControlPanel, ListView } from '@/components/ui';

export default function EmployeesPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';
  const { search, setSearch, filters, setFilter, groupBy, setGroupBy } = useListControls();

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const emp = await api.listEmployees({ limit: 200 });
      setEmployees(emp.employees);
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
      applyListControls(employees, {
        search,
        getSearchText: (emp) =>
          `${emp.full_name} ${emp.email} ${emp.employee_code} ${emp.job_title || ''} ${emp.department_name || ''}`,
        filters,
        getFilterValue: (emp, key) => {
          if (key === 'status') return emp.status;
          if (key === 'department') return emp.department_name || '';
          return '';
        },
      }),
    [employees, filters, search],
  );

  const statusLabel = (status: string) =>
    t(`employees.${status === 'on_leave' ? 'onLeave' : status}` as never);

  return (
    <div className="space-y-6">
      <ControlPanel
        title={t('employees.title')}
        createHref="/employees/new"
        canCreate={isAdmin}
        search={search}
        onSearchChange={setSearch}
        filters={[
          {
            key: 'status',
            label: t('employees.status'),
            options: uniqueOptions(employees, (emp) => emp.status, statusLabel),
          },
          {
            key: 'department',
            label: t('employees.department'),
            options: uniqueOptions(employees, (emp) => emp.department_name),
          },
        ]}
        activeFilters={filters}
        onFilterChange={setFilter}
        groupByOptions={[
          { value: 'department', label: t('employees.department') },
          { value: 'status', label: t('employees.status') },
        ]}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
      />

      <ListView
        records={records}
        loading={loading}
        emptyMessage={t('employees.empty')}
        getRowId={(emp) => emp.id}
        onRowClick={(emp) => router.push(`/employees/${emp.id}`)}
        groupBy={groupBy}
        getGroupValue={(emp, key) =>
          key === 'department' ? emp.department_name || '—' : emp.status
        }
        getGroupLabel={(value, key) => (key === 'status' ? statusLabel(value) : value)}
        columns={[
          { key: 'employee_code', header: t('employees.employeeCode'), className: 'font-mono text-xs' },
          { key: 'full_name', header: t('employees.fullName'), className: 'font-medium' },
          { key: 'email', header: t('employees.email'), className: 'text-foreground-muted' },
          {
            key: 'job_title',
            header: t('employees.jobTitle'),
            render: (emp) => emp.job_title || '—',
          },
          {
            key: 'department',
            header: t('employees.department'),
            render: (emp) => emp.department_name || '—',
          },
          {
            key: 'status',
            header: t('employees.status'),
            render: (emp) => (
              <Badge
                variant={
                  emp.status === 'active'
                    ? 'success'
                    : emp.status === 'on_leave'
                      ? 'warning'
                      : 'danger'
                }
                size="sm"
              >
                {statusLabel(emp.status)}
              </Badge>
            ),
          },
        ]}
      />
    </div>
  );
}
