'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, Employee, LeaveBalance, ServerNotRespondingError } from '@/lib/api';
import {
  Badge,
  Breadcrumb,
  Button,
  Card,
  FormActionPanel,
  Input,
  LoadingSpinner,
} from '@/components/ui';
import { EmployeeForm } from '../EmployeeForm';

export default function EmployeeDetailPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin =
    user?.role === 'admin' ||
    user?.role === 'manager' ||
    Boolean(user?.is_superuser);

  const [employee, setEmployee] = useState<Employee | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [editing, setEditing] = useState(false);
  const [balanceYear, setBalanceYear] = useState(String(new Date().getFullYear()));
  const [balances, setBalances] = useState<LeaveBalance[]>([]);
  const [balancesLoading, setBalancesLoading] = useState(false);

  const load = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await api.getEmployee(params.id);
      setEmployee(res.employee);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) {
        router.push('/server-error');
        return;
      }
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [params?.id, router]);

  useEffect(() => {
    load();
  }, [load]);

  const loadBalances = useCallback(async () => {
    if (!isAdmin || !params?.id) return;
    const year = Number(balanceYear);
    if (!Number.isFinite(year) || year < 1900) return;
    setBalancesLoading(true);
    try {
      const res = await api.listLeaveBalances({
        employee_id: params.id,
        year,
      });
      setBalances(res.balances);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) {
        router.push('/server-error');
        return;
      }
      setBalances([]);
    } finally {
      setBalancesLoading(false);
    }
  }, [balanceYear, isAdmin, params?.id, router]);

  useEffect(() => {
    loadBalances();
  }, [loadBalances]);

  if (loading) return <LoadingSpinner />;
  if (notFound || !employee) {
    return (
      <Card>
        <p className="text-foreground-muted">Employee not found.</p>
        <div className="mt-4">
          <Link href="/employees">
            <Button variant="secondary">{t('common.back')}</Button>
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Breadcrumb
        items={[
          { label: t('nav.employees'), href: '/employees' },
          { label: employee.full_name },
        ]}
      />
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-2xl font-bold text-foreground">
            {employee.full_name}
          </h1>
          <Badge
            variant={
              employee.status === 'active'
                ? 'success'
                : employee.status === 'on_leave'
                  ? 'warning'
                  : 'danger'
            }
          >
            {t(
              `employees.${
                employee.status === 'on_leave' ? 'onLeave' : employee.status
              }` as never,
            )}
          </Badge>
        </div>
        <div className="flex gap-2">
          <FormActionPanel />
          <Link href="/employees">
            <Button variant="secondary">{t('common.back')}</Button>
          </Link>
          {isAdmin && !editing && (
            <Button onClick={() => setEditing(true)}>{t('common.edit')}</Button>
          )}
        </div>
      </div>

      {editing ? (
        <EmployeeForm mode="edit" employee={employee} />
      ) : (
        <Card>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
            <Field label={t('employees.employeeCode')} value={employee.employee_code} />
            <Field label={t('employees.email')} value={employee.email} />
            <Field label={t('employees.firstName')} value={employee.first_name} />
            <Field label={t('employees.lastName')} value={employee.last_name} />
            <Field label={t('employees.phone')} value={employee.phone || '-'} />
            <Field label={t('employees.jobTitle')} value={employee.job_title || '-'} />
            <Field
              label={t('employees.department')}
              value={employee.department_name || '-'}
            />
            <Field
              label={t('employees.contractType')}
              value={t(
                `employees.${
                  employee.contract_type === 'full_time'
                    ? 'fullTime'
                    : employee.contract_type === 'part_time'
                      ? 'partTime'
                      : employee.contract_type
                }` as never,
              )}
            />
            <Field
              label={t('employees.hireDate')}
              value={employee.hire_date?.slice(0, 10) || '-'}
            />
            <Field
              label={t('employees.dateOfBirth')}
              value={employee.date_of_birth?.slice(0, 10) || '-'}
            />
            <Field
              label={t('employees.salary')}
              value={
                employee.salary != null
                  ? `${employee.salary} ${employee.currency || ''}`.trim()
                  : '-'
              }
            />
            <Field
              label={t('employees.nationality')}
              value={employee.nationality || '-'}
            />
            <div className="sm:col-span-2">
              <div className="text-xs uppercase tracking-wider text-foreground-muted mb-1">
                {t('employees.address')}
              </div>
              <div className="text-sm text-foreground whitespace-pre-line">
                {employee.address || '-'}
              </div>
            </div>
          </div>
        </Card>
      )}

      {isAdmin && (
        <Card>
          <div className="flex items-start justify-between flex-wrap gap-3 mb-4">
            <h3 className="text-lg font-semibold text-foreground">
              {t('leaves.balances')}
            </h3>
            <div className="w-28">
              <Input
                type="number"
                label={t('leaves.year')}
                value={balanceYear}
                onChange={(e) => setBalanceYear(e.target.value)}
              />
            </div>
          </div>
          {balancesLoading ? (
            <LoadingSpinner />
          ) : balances.length === 0 ? (
            <p className="text-sm text-foreground-muted">{t('leaves.emptyReports')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-card-border text-foreground-muted">
                    <th className="p-2 text-start">{t('leaves.leaveType')}</th>
                    <th className="p-2 text-start">{t('leaves.entitled')}</th>
                    <th className="p-2 text-start">{t('leaves.allocated')}</th>
                    <th className="p-2 text-start">{t('leaves.accrued')}</th>
                    <th className="p-2 text-start">{t('leaves.carriedOver')}</th>
                    <th className="p-2 text-start">{t('leaves.taken')}</th>
                    <th className="p-2 text-start">{t('leaves.remaining')}</th>
                  </tr>
                </thead>
                <tbody>
                  {balances.map((b) => (
                    <tr
                      key={b.leave_type_id}
                      className="border-b border-card-border last:border-b-0"
                    >
                      <td className="p-2 font-medium">{b.leave_type_name}</td>
                      <td className="p-2 font-mono">{fmtDays(b.entitled)}</td>
                      <td className="p-2 font-mono">{fmtDays(b.allocated ?? 0)}</td>
                      <td className="p-2 font-mono">{fmtDays(b.accrued ?? 0)}</td>
                      <td className="p-2 font-mono">{fmtDays(b.carried_over ?? 0)}</td>
                      <td className="p-2 font-mono">{fmtDays(b.taken)}</td>
                      <td className="p-2 font-mono text-primary font-semibold">
                        {fmtDays(b.remaining)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function fmtDays(n: number): string {
  return Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wider text-foreground-muted mb-1">
        {label}
      </div>
      <div className="text-sm text-foreground">{value}</div>
    </div>
  );
}
