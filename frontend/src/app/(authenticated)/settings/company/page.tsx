'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppDispatch } from '@/lib/redux/hooks';
import { setCompany } from '@/lib/redux/slices/authSlice';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, ServerNotRespondingError } from '@/lib/api';
import { Button, Card, Input, LoadingSpinner } from '@/components/ui';

export default function SettingsCompanyPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const dispatch = useAppDispatch();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: 'My Company',
    email: '',
    phone: '',
    website: '',
    address: '',
  });

  useEffect(() => {
    const load = async () => {
      try {
        const company = await api.getCompany();
        setForm({
          name: company.name || 'My Company',
          email: company.email || '',
          phone: company.phone || '',
          website: company.website || '',
          address: company.address || '',
        });
      } catch (err) {
        if (err instanceof ServerNotRespondingError) router.push('/server-error');
        else setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [router]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const res = await api.updateCompany(form);
      dispatch(setCompany(res.company));
      setMessage(t('settings.companySaved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-foreground">{t('settings.companyTitle')}</h1>
        <p className="text-sm text-foreground-muted mt-1">{t('settings.companyDesc')}</p>
      </div>

      <form onSubmit={save} className="space-y-4">
        <Card>
          <div className="grid grid-cols-1 gap-4">
            <Input
              label={t('settings.companyName')}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
            <Input
              label={t('settings.companyEmail')}
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <Input
              label={t('settings.companyPhone')}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <Input
              label={t('settings.companyWebsite')}
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
            />
            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">
                {t('settings.companyAddress')}
              </label>
              <textarea
                className="w-full px-4 py-2.5 rounded-lg bg-input-bg text-foreground border border-input-border focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                rows={3}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
          </div>
        </Card>

        {error && (
          <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
        )}
        {message && (
          <div className="p-3 rounded-lg bg-success/10 text-success text-sm">{message}</div>
        )}

        <div className="flex justify-end">
          <Button type="submit" loading={saving}>
            {t('common.save')}
          </Button>
        </div>
      </form>
    </div>
  );
}
