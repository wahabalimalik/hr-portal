'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, LeaveType, ServerNotRespondingError } from '@/lib/api';
import {
  Breadcrumb,
  Button,
  Card,
  Input,
  LoadingSpinner,
  Select,
} from '@/components/ui';

export default function NewLeaveRequestPage() {
  const { t } = useTranslation();
  const router = useRouter();

  const [types, setTypes] = useState<LeaveType[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    leave_type_id: '',
    from_date: '',
    to_date: '',
    reason: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .listLeaveTypes()
      .then((res) => setTypes(res.leave_types))
      .catch((err) => {
        if (err instanceof ServerNotRespondingError) router.push('/server-error');
      })
      .finally(() => setLoading(false));
  }, [router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await api.createLeaveRequest(form);
      router.push(`/leaves/${res.leave_request.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-4">
      <Breadcrumb
        items={[
          { label: t('nav.leaves'), href: '/leaves' },
          { label: t('leaves.newRequest') },
        ]}
      />
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-foreground">
          {t('leaves.newRequest')}
        </h1>
        <Link
          href="/leaves"
          className="text-sm text-foreground-muted hover:text-primary transition-colors"
        >
          {t('common.back')}
        </Link>
      </div>

      <form onSubmit={submit} className="space-y-6">
        <Card>
          <div className="space-y-4">
            <Select
              label={t('leaves.leaveType')}
              value={form.leave_type_id}
              onChange={(e) => setForm({ ...form, leave_type_id: e.target.value })}
              options={[
                { value: '', label: '-' },
                ...types.map((tp) => ({ value: tp.id, label: tp.name_en })),
              ]}
              required
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                type="date"
                label={t('leaves.fromDate')}
                value={form.from_date}
                onChange={(e) => setForm({ ...form, from_date: e.target.value })}
                required
              />
              <Input
                type="date"
                label={t('leaves.toDate')}
                value={form.to_date}
                onChange={(e) => setForm({ ...form, to_date: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">
                {t('leaves.reason')}
              </label>
              <textarea
                className="w-full px-4 py-2.5 rounded-lg bg-input-bg text-foreground border border-input-border focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                rows={3}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
              />
            </div>
            {error && (
              <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm break-words">
                {error}
              </div>
            )}
          </div>
        </Card>

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => router.push('/leaves')}
          >
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={submitting}>
            {t('common.submit')}
          </Button>
        </div>
      </form>
    </div>
  );
}
