'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, Employee, ServerNotRespondingError } from '@/lib/api';
import { Badge, Button, Card, Input, LoadingSpinner } from '@/components/ui';

export default function EmployeesPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const emp = await api.listEmployees({ search: search || undefined, limit: 100 });
      setEmployees(emp.employees);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [router, search]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-foreground">{t('employees.title')}</h1>
        {isAdmin && (
          <Link href="/employees/new">
            <Button>{t('employees.addEmployee')}</Button>
          </Link>
        )}
      </div>

      <Card padding="sm">
        <Input
          placeholder={t('employees.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </Card>

      {loading ? (
        <LoadingSpinner />
      ) : employees.length === 0 ? (
        <Card>
          <p className="text-foreground-muted">{t('employees.empty')}</p>
        </Card>
      ) : (
        <Card padding="none">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-card-border text-start text-foreground-muted">
                  <th className="p-3 text-start">{t('employees.employeeCode')}</th>
                  <th className="p-3 text-start">{t('employees.fullName')}</th>
                  <th className="p-3 text-start">{t('employees.email')}</th>
                  <th className="p-3 text-start">{t('employees.jobTitle')}</th>
                  <th className="p-3 text-start">{t('employees.department')}</th>
                  <th className="p-3 text-start">{t('employees.status')}</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((emp) => (
                  <tr
                    key={emp.id}
                    onClick={() => router.push(`/employees/${emp.id}`)}
                    className="border-b border-card-border last:border-b-0 cursor-pointer hover:bg-background-secondary transition-colors"
                  >
                    <td className="p-3 font-mono text-xs">{emp.employee_code}</td>
                    <td className="p-3 font-medium">{emp.full_name}</td>
                    <td className="p-3 text-foreground-muted">{emp.email}</td>
                    <td className="p-3">{emp.job_title || '-'}</td>
                    <td className="p-3">{emp.department_name || '-'}</td>
                    <td className="p-3">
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
                        {t(`employees.${emp.status === 'on_leave' ? 'onLeave' : emp.status}` as never)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
