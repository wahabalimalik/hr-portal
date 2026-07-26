'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, Department, Employee } from '@/lib/api';
import { Button, Card, Input, Select } from '@/components/ui';

const contractTypes = ['full_time', 'part_time', 'contractor', 'intern'];
const statuses = ['active', 'on_leave', 'terminated'];

type FormState = {
  employee_code: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  job_title: string;
  department_id: string;
  manager_id: string;
  hire_date: string;
  contract_type: string;
  status: string;
  salary: string;
  currency: string;
  address: string;
  date_of_birth: string;
  nationality: string;
  role: string;
};

const emptyForm: FormState = {
  employee_code: '',
  first_name: '',
  last_name: '',
  email: '',
  phone: '',
  job_title: '',
  department_id: '',
  manager_id: '',
  hire_date: '',
  contract_type: 'full_time',
  status: 'active',
  salary: '',
  currency: 'USD',
  address: '',
  date_of_birth: '',
  nationality: '',
  role: 'employee',
};

function toForm(emp: Employee): FormState {
  return {
    employee_code: emp.employee_code || '',
    first_name: emp.first_name || '',
    last_name: emp.last_name || '',
    email: emp.email || '',
    phone: emp.phone || '',
    job_title: emp.job_title || '',
    department_id: emp.department_id || '',
    manager_id: emp.manager_id || '',
    hire_date: emp.hire_date?.slice(0, 10) || '',
    contract_type: emp.contract_type || 'full_time',
    status: emp.status || 'active',
    salary: emp.salary != null ? String(emp.salary) : '',
    currency: emp.currency || 'USD',
    address: emp.address || '',
    date_of_birth: emp.date_of_birth?.slice(0, 10) || '',
    nationality: emp.nationality || '',
    role: 'employee',
  };
}

interface Props {
  mode: 'create' | 'edit';
  employee?: Employee;
}

export function EmployeeForm({ mode, employee }: Props) {
  const { t } = useTranslation();
  const router = useRouter();

  const [form, setForm] = useState<FormState>(() =>
    employee ? toForm(employee) : emptyForm,
  );
  const [departments, setDepartments] = useState<Department[]>([]);
  const [managers, setManagers] = useState<Employee[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.listDepartments(), api.listEmployees({ limit: 200 })])
      .then(([deps, emps]) => {
        setDepartments(deps.departments);
        setManagers(emps.employees);
      })
      .catch(() => undefined);
  }, []);

  const managerOptions = useMemo(
    () =>
      [{ value: '', label: '-' }].concat(
        managers
          .filter((m) => !employee || m.id !== employee.id)
          .map((m) => ({ value: m.id, label: `${m.full_name} (${m.employee_code})` })),
      ),
    [managers, employee],
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        employee_code: form.employee_code,
        first_name: form.first_name,
        last_name: form.last_name,
        email: form.email,
        phone: form.phone || undefined,
        job_title: form.job_title || undefined,
        department_id: form.department_id || undefined,
        manager_id: form.manager_id || undefined,
        hire_date: form.hire_date || undefined,
        contract_type: form.contract_type,
        status: form.status,
        salary: form.salary ? Number(form.salary) : undefined,
        currency: form.currency || 'USD',
        address: form.address || undefined,
        date_of_birth: form.date_of_birth || undefined,
        nationality: form.nationality || undefined,
        role: form.role,
      };

      if (mode === 'create') {
        const res = await api.createEmployee(payload as never);
        router.push(`/employees/${res.employee.id}`);
      } else if (employee) {
        await api.updateEmployee(employee.id, payload as never);
        router.push(`/employees/${employee.id}`);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const del = async () => {
    if (!employee) return;
    if (!confirm(`${t('common.delete')}?`)) return;
    setSubmitting(true);
    try {
      await api.deleteEmployee(employee.id);
      router.push('/employees');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label={t('employees.employeeCode')}
            value={form.employee_code}
            onChange={(e) =>
              setForm({ ...form, employee_code: e.target.value.toUpperCase() })
            }
            disabled={mode === 'edit'}
            required
          />
          <Input
            label={t('employees.email')}
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            disabled={mode === 'edit'}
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
            label={t('employees.phone')}
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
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
            label={t('employees.manager')}
            value={form.manager_id}
            onChange={(e) => setForm({ ...form, manager_id: e.target.value })}
            options={managerOptions}
          />
          <Select
            label={t('employees.contractType')}
            value={form.contract_type}
            onChange={(e) => setForm({ ...form, contract_type: e.target.value })}
            options={contractTypes.map((c) => ({
              value: c,
              label: t(
                `employees.${c === 'full_time' ? 'fullTime' : c === 'part_time' ? 'partTime' : c}` as never,
              ),
            }))}
          />
          <Select
            label={t('employees.status')}
            value={form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value })}
            options={statuses.map((s) => ({
              value: s,
              label: t(`employees.${s === 'on_leave' ? 'onLeave' : s}` as never),
            }))}
          />
          <Input
            type="date"
            label={t('employees.hireDate')}
            value={form.hire_date}
            onChange={(e) => setForm({ ...form, hire_date: e.target.value })}
          />
          <Input
            type="date"
            label={t('employees.dateOfBirth')}
            value={form.date_of_birth}
            onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
          />
          <Input
            type="number"
            label={t('employees.salary')}
            value={form.salary}
            onChange={(e) => setForm({ ...form, salary: e.target.value })}
          />
          <Input
            label={t('employees.currency')}
            value={form.currency}
            onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
          />
          <Input
            label={t('employees.nationality')}
            value={form.nationality}
            onChange={(e) => setForm({ ...form, nationality: e.target.value })}
          />
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-foreground mb-1.5">
              {t('employees.address')}
            </label>
            <textarea
              className="w-full px-4 py-2.5 rounded-lg bg-input-bg text-foreground border border-input-border focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>
          {mode === 'create' && (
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
          )}
        </div>
        {error && (
          <div className="mt-4 p-3 rounded-lg bg-danger/10 text-danger text-sm break-words">
            {error}
          </div>
        )}
      </Card>

      <div className="flex flex-wrap justify-end gap-2">
        {mode === 'edit' && employee && (
          <Button type="button" variant="danger" onClick={del} disabled={submitting}>
            {t('common.delete')}
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          onClick={() =>
            mode === 'edit' && employee
              ? router.push(`/employees/${employee.id}`)
              : router.push('/employees')
          }
        >
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={submitting}>
          {mode === 'create' ? t('common.create') : t('common.save')}
        </Button>
      </div>
    </form>
  );
}
