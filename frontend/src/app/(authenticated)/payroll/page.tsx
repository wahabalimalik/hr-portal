'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { applyListControls, uniqueOptions, useListControls } from '@/lib/listControls';
import { api, Payslip, ServerNotRespondingError } from '@/lib/api';
import { Badge, Button, ControlPanel, ListView } from '@/components/ui';

const statusVariant: Record<string, 'success' | 'warning' | 'danger' | 'default' | 'info'> = {
  paid: 'success',
  issued: 'info',
  draft: 'warning',
};

export default function PayrollPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';
  const { search, setSearch, filters, setFilter, groupBy, setGroupBy } = useListControls();

  const [payslips, setPayslips] = useState<Payslip[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = isAdmin
        ? await api.listPayslips({ limit: 200 })
        : await api.myPayslips(50);
      setPayslips(res.payslips);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, router]);

  useEffect(() => {
    load();
  }, [load]);

  const records = useMemo(
    () =>
      applyListControls(payslips, {
        search,
        getSearchText: (p) =>
          `${p.employee_name} ${p.period_start} ${p.period_end} ${p.status} ${p.currency}`,
        filters,
        getFilterValue: (p, key) => (key === 'status' ? p.status : ''),
      }),
    [filters, payslips, search],
  );

  return (
    <div className="space-y-6">
      <ControlPanel
        title={isAdmin ? t('payroll.allPayslips') : t('payroll.myPayslips')}
        canCreate={false}
        search={search}
        onSearchChange={setSearch}
        filters={[
          {
            key: 'status',
            label: t('payroll.status'),
            options: uniqueOptions(payslips, (p) => p.status, (v) =>
              t(`payroll.${v}` as never),
            ),
          },
        ]}
        activeFilters={filters}
        onFilterChange={setFilter}
        groupByOptions={[
          { value: 'status', label: t('payroll.status') },
          { value: 'employee', label: t('employees.fullName') },
        ]}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
      />

      <ListView
        records={records}
        loading={loading}
        emptyMessage={t('payroll.empty')}
        getRowId={(p) => p.id}
        groupBy={groupBy}
        getGroupValue={(p, key) => (key === 'employee' ? p.employee_name : p.status)}
        getGroupLabel={(value, key) =>
          key === 'status' ? t(`payroll.${value}` as never) : value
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
          { key: 'period_start', header: t('payroll.periodStart') },
          { key: 'period_end', header: t('payroll.periodEnd') },
          {
            key: 'gross',
            header: t('payroll.gross'),
            className: 'text-end font-mono',
            render: (p: Payslip) => p.gross.toFixed(2),
          },
          {
            key: 'deductions',
            header: t('payroll.deductions'),
            className: 'text-end font-mono',
            render: (p: Payslip) => p.deductions.toFixed(2),
          },
          {
            key: 'net',
            header: t('payroll.net'),
            className: 'text-end font-mono font-semibold',
            render: (p: Payslip) => p.net.toFixed(2),
          },
          { key: 'currency', header: t('payroll.currency') },
          {
            key: 'status',
            header: t('payroll.status'),
            render: (p: Payslip) => (
              <Badge variant={statusVariant[p.status] || 'default'} size="sm">
                {t(`payroll.${p.status}` as never)}
              </Badge>
            ),
          },
          {
            key: 'actions',
            header: t('common.actions'),
            render: (p: Payslip) =>
              p.pdf_url ? (
                <a href={p.pdf_url} target="_blank" rel="noopener noreferrer">
                  <Button size="sm" variant="secondary">
                    {t('payroll.downloadPdf')}
                  </Button>
                </a>
              ) : (
                '—'
              ),
          },
        ]}
      />
    </div>
  );
}
