'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppDispatch } from '@/lib/redux/hooks';
import { updateProfile as updateProfileAction } from '@/lib/redux/slices/authSlice';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, Employee, HRUser, ServerNotRespondingError } from '@/lib/api';
import { Button, Card, Input, LoadingSpinner } from '@/components/ui';

export default function ProfilePage() {
  const { t } = useTranslation();
  const router = useRouter();
  const dispatch = useAppDispatch();

  const [me, setMe] = useState<HRUser | null>(null);
  const [emp, setEmp] = useState<Employee | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', address: '', nationality: '' });

  const load = useCallback(async () => {
    try {
      const res = await api.getProfile();
      setMe(res.user);
      setEmp(res.employee);
      setForm({
        name: res.user?.name || '',
        phone: res.employee?.phone || '',
        address: res.employee?.address || '',
        nationality: res.employee?.nationality || '',
      });
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      await api.updateProfile(form);
      dispatch(updateProfileAction({ name: form.name }));
      setMessage(t('profile.updateSuccess'));
      await load();
    } finally {
      setSaving(false);
    }
  };

  if (loading || !me) return <LoadingSpinner />;

  return (
    <div className="space-y-6 max-w-3xl">
      <h1 className="text-2xl font-bold text-foreground">{t('profile.title')}</h1>

      <Card>
        <h3 className="text-lg font-semibold text-foreground mb-4">{t('profile.personal')}</h3>
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label={t('auth.email')} value={me.email} disabled />
            <Input label={t('employees.employeeCode')} value={me.employee_code} disabled />
            <Input
              label={t('employees.fullName')}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
            <Input
              label={t('employees.phone')}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <Input
              label={t('employees.nationality')}
              value={form.nationality}
              onChange={(e) => setForm({ ...form, nationality: e.target.value })}
            />
            <Input
              label={t('employees.address')}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>

          {message && (
            <div className="p-3 rounded-lg bg-success/10 text-success text-sm">{message}</div>
          )}

          <div className="flex justify-end">
            <Button type="submit" loading={saving}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Card>

      {emp && (
        <Card>
          <h3 className="text-lg font-semibold text-foreground mb-4">{t('profile.employment')}</h3>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-foreground-muted">{t('employees.jobTitle')}</dt>
              <dd className="text-foreground font-medium">{emp.job_title || '-'}</dd>
            </div>
            <div>
              <dt className="text-foreground-muted">{t('employees.department')}</dt>
              <dd className="text-foreground font-medium">{emp.department_name || '-'}</dd>
            </div>
            <div>
              <dt className="text-foreground-muted">{t('employees.hireDate')}</dt>
              <dd className="text-foreground font-medium">{emp.hire_date || '-'}</dd>
            </div>
            <div>
              <dt className="text-foreground-muted">{t('employees.contractType')}</dt>
              <dd className="text-foreground font-medium">{emp.contract_type}</dd>
            </div>
            <div>
              <dt className="text-foreground-muted">{t('employees.status')}</dt>
              <dd className="text-foreground font-medium">{emp.status}</dd>
            </div>
            <div>
              <dt className="text-foreground-muted">{t('profile.account')}</dt>
              <dd className="text-foreground font-medium">{me.role}</dd>
            </div>
          </dl>
        </Card>
      )}
    </div>
  );
}
