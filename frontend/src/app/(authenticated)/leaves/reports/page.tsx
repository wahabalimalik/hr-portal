'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, LeaveBalance, ServerNotRespondingError } from '@/lib/api';
import { Card, Input, LoadingSpinner, Pagination } from '@/components/ui';

type TabKey = 'by-employee' | 'by-type' | 'balance';

type EmployeeRow = {
  employee_id: string;
  employee_name: string;
  year: number;
  entitled: number;
  allocated: number;
  accrued: number;
  carried_over: number;
  taken: number;
  remaining: number;
  leave_type_count: number;
};

type TypeRow = {
  leave_type_id: string;
  leave_type_name: string;
  year: number;
  entitled: number;
  allocated: number;
  accrued: number;
  carried_over: number;
  taken: number;
  remaining: number;
  employee_count: number;
};

const PAGE_SIZE = 20;

function fmt(n: number): string {
  return Number(n || 0).toLocaleString(undefined, {
    maximumFractionDigits: 2,
  });
}

export default function LeaveReportsPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin =
    user?.role === 'admin' || user?.role === 'manager' || Boolean(user?.is_superuser);

  const [tab, setTab] = useState<TabKey>('by-employee');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [employeeRows, setEmployeeRows] = useState<EmployeeRow[]>([]);
  const [typeRows, setTypeRows] = useState<TypeRow[]>([]);
  const [balanceRows, setBalanceRows] = useState<LeaveBalance[]>([]);

  useEffect(() => {
    if (user && !isAdmin) {
      router.replace('/leaves');
    }
  }, [user, isAdmin, router]);

  const yearNum = useMemo(() => {
    const n = Number(year);
    return Number.isFinite(n) && n > 1900 ? n : new Date().getFullYear();
  }, [year]);

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    const offset = (page - 1) * PAGE_SIZE;
    try {
      if (tab === 'by-employee') {
        const res = await api.leaveReportByEmployee({
          year: yearNum,
          limit: PAGE_SIZE,
          offset,
        });
        setEmployeeRows(res.rows);
        setTotal(res.total);
      } else if (tab === 'by-type') {
        const res = await api.leaveReportByType({
          year: yearNum,
          limit: PAGE_SIZE,
          offset,
        });
        setTypeRows(res.rows);
        setTotal(res.total);
      } else {
        const res = await api.leaveReportBalance({
          year: yearNum,
          limit: PAGE_SIZE,
          offset,
        });
        setBalanceRows(res.rows);
        setTotal(res.total);
      }
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, page, router, tab, yearNum]);

  useEffect(() => {
    load();
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'by-employee', label: t('leaves.reportByEmployee') },
    { key: 'by-type', label: t('leaves.reportByType') },
    { key: 'balance', label: t('leaves.reportBalance') },
  ];

  if (!isAdmin) {
    return <LoadingSpinner />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t('leaves.reportsTitle')}</h1>
          <p className="text-sm text-foreground-muted mt-1">{t('leaves.reportsDesc')}</p>
        </div>
        <div className="w-32">
          <Input
            type="number"
            label={t('leaves.year')}
            value={year}
            onChange={(e) => {
              setYear(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-card-border pb-2">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => {
              setTab(item.key);
              setPage(1);
            }}
            className={`px-3 py-1.5 text-sm rounded-lg transition-colors ${
              tab === item.key
                ? 'bg-primary text-white'
                : 'text-foreground-muted hover:bg-background-secondary'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : (
        <Card padding="none">
          <div className="overflow-x-auto">
            {tab === 'by-employee' && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-card-border text-foreground-muted">
                    <th className="p-3 text-start">{t('employees.fullName')}</th>
                    <th className="p-3 text-start">{t('leaves.entitled')}</th>
                    <th className="p-3 text-start">{t('leaves.taken')}</th>
                    <th className="p-3 text-start">{t('leaves.remaining')}</th>
                    <th className="p-3 text-start">{t('leaves.allocated')}</th>
                    <th className="p-3 text-start">{t('leaves.accrued')}</th>
                    <th className="p-3 text-start">{t('leaves.typesTitle')}</th>
                  </tr>
                </thead>
                <tbody>
                  {employeeRows.length === 0 ? (
                    <tr>
                      <td className="p-4 text-foreground-muted" colSpan={7}>
                        {t('leaves.emptyReports')}
                      </td>
                    </tr>
                  ) : (
                    employeeRows.map((r) => (
                      <tr
                        key={r.employee_id}
                        className="border-b border-card-border last:border-b-0"
                      >
                        <td className="p-3 font-medium">{r.employee_name || r.employee_id}</td>
                        <td className="p-3 font-mono">{fmt(r.entitled)}</td>
                        <td className="p-3 font-mono">{fmt(r.taken)}</td>
                        <td className="p-3 font-mono text-primary font-semibold">
                          {fmt(r.remaining)}
                        </td>
                        <td className="p-3 font-mono">{fmt(r.allocated)}</td>
                        <td className="p-3 font-mono">{fmt(r.accrued)}</td>
                        <td className="p-3 font-mono">{r.leave_type_count}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {tab === 'by-type' && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-card-border text-foreground-muted">
                    <th className="p-3 text-start">{t('leaves.leaveType')}</th>
                    <th className="p-3 text-start">{t('leaves.entitled')}</th>
                    <th className="p-3 text-start">{t('leaves.taken')}</th>
                    <th className="p-3 text-start">{t('leaves.remaining')}</th>
                    <th className="p-3 text-start">{t('leaves.allocated')}</th>
                    <th className="p-3 text-start">{t('leaves.accrued')}</th>
                    <th className="p-3 text-start">{t('employees.title')}</th>
                  </tr>
                </thead>
                <tbody>
                  {typeRows.length === 0 ? (
                    <tr>
                      <td className="p-4 text-foreground-muted" colSpan={7}>
                        {t('leaves.emptyReports')}
                      </td>
                    </tr>
                  ) : (
                    typeRows.map((r) => (
                      <tr
                        key={r.leave_type_id}
                        className="border-b border-card-border last:border-b-0"
                      >
                        <td className="p-3 font-medium">
                          {r.leave_type_name || r.leave_type_id}
                        </td>
                        <td className="p-3 font-mono">{fmt(r.entitled)}</td>
                        <td className="p-3 font-mono">{fmt(r.taken)}</td>
                        <td className="p-3 font-mono text-primary font-semibold">
                          {fmt(r.remaining)}
                        </td>
                        <td className="p-3 font-mono">{fmt(r.allocated)}</td>
                        <td className="p-3 font-mono">{fmt(r.accrued)}</td>
                        <td className="p-3 font-mono">{r.employee_count}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {tab === 'balance' && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-card-border text-foreground-muted">
                    <th className="p-3 text-start">{t('employees.fullName')}</th>
                    <th className="p-3 text-start">{t('leaves.leaveType')}</th>
                    <th className="p-3 text-start">{t('leaves.entitled')}</th>
                    <th className="p-3 text-start">{t('leaves.taken')}</th>
                    <th className="p-3 text-start">{t('leaves.remaining')}</th>
                    <th className="p-3 text-start">{t('leaves.allocated')}</th>
                    <th className="p-3 text-start">{t('leaves.accrued')}</th>
                    <th className="p-3 text-start">{t('leaves.carriedOver')}</th>
                  </tr>
                </thead>
                <tbody>
                  {balanceRows.length === 0 ? (
                    <tr>
                      <td className="p-4 text-foreground-muted" colSpan={8}>
                        {t('leaves.emptyReports')}
                      </td>
                    </tr>
                  ) : (
                    balanceRows.map((r) => (
                      <tr
                        key={`${r.employee_id}-${r.leave_type_id}`}
                        className="border-b border-card-border last:border-b-0"
                      >
                        <td className="p-3 font-medium">
                          {r.employee_name || r.employee_id}
                        </td>
                        <td className="p-3">{r.leave_type_name}</td>
                        <td className="p-3 font-mono">{fmt(r.entitled)}</td>
                        <td className="p-3 font-mono">{fmt(r.taken)}</td>
                        <td className="p-3 font-mono text-primary font-semibold">
                          {fmt(r.remaining)}
                        </td>
                        <td className="p-3 font-mono">{fmt(r.allocated ?? 0)}</td>
                        <td className="p-3 font-mono">{fmt(r.accrued ?? 0)}</td>
                        <td className="p-3 font-mono">{fmt(r.carried_over ?? 0)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
          {total > 0 && (
            <div className="px-3 border-t border-card-border">
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                onPageChange={setPage}
                totalItems={total}
                itemsPerPage={PAGE_SIZE}
              />
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
