'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import {
  api,
  Department,
  Employee,
  ServerNotRespondingError,
} from '@/lib/api';
import { Badge, Button, Card, Input, LoadingSpinner, Modal, Select } from '@/components/ui';

const contractTypes = ['full_time', 'part_time', 'contractor', 'intern'];

export default function EmployeesPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    employee_code: '',
    first_name: '',
    last_name: '',
    email: '',
    job_title: '',
    department_id: '',
    contract_type: 'full_time',
    role: 'employee',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [emp, deps] = await Promise.all([
        api.listEmployees({ search: search || undefined, limit: 100 }),
        api.listDepartments(),
      ]);
      setEmployees(emp.employees);
      setDepartments(deps.departments);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [router, search]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await api.createEmployee(form);
      setModalOpen(false);
      setForm({
        employee_code: '',
        first_name: '',
        last_name: '',
        email: '',
        job_title: '',
        department_id: '',
        contract_type: 'full_time',
        role: 'employee',
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-foreground">{t('employees.title')}</h1>
        {isAdmin && (
          <Button onClick={() => setModalOpen(true)}>{t('employees.addEmployee')}</Button>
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
                  <tr key={emp.id} className="border-b border-card-border last:border-b-0">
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

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t('employees.addEmployee')}
        size="lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label={t('employees.employeeCode')}
              value={form.employee_code}
              onChange={(e) => setForm({ ...form, employee_code: e.target.value.toUpperCase() })}
              required
            />
            <Input
              label={t('employees.email')}
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
            <Input
              label={t('employees.firstName')}
              value={form.first_name}
              onChange={(e) => setForm({ ...form, first_name: e.target.value })}
              required
            />
            <Input
              label={t('employees.lastName')}
              value={form.last_name}
              onChange={(e) => setForm({ ...form, last_name: e.target.value })}
              required
            />
            <Input
              label={t('employees.jobTitle')}
              value={form.job_title}
              onChange={(e) => setForm({ ...form, job_title: e.target.value })}
            />
            <Select
              label={t('employees.department')}
              value={form.department_id}
              onChange={(e) => setForm({ ...form, department_id: e.target.value })}
              options={[
                { value: '', label: '-' },
                ...departments.map((d) => ({ value: d.id, label: d.name_en })),
              ]}
            />
            <Select
              label={t('employees.contractType')}
              value={form.contract_type}
              onChange={(e) => setForm({ ...form, contract_type: e.target.value })}
              options={contractTypes.map((c) => ({
                value: c,
                label: t(`employees.${c === 'full_time' ? 'fullTime' : c === 'part_time' ? 'partTime' : c}` as never),
              }))}
            />
            <Select
              label={t('employees.role')}
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              options={[
                { value: 'employee', label: 'employee' },
                { value: 'manager', label: 'manager' },
                { value: 'admin', label: 'admin' },
              ]}
            />
          </div>
          {error && <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={submitting}>
              {t('common.create')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
