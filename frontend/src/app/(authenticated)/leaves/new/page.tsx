'use client';

import { useEffect, useMemo, useState } from 'react';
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
    half_day_period: 'am',
    start_time: '09:00',
    end_time: '13:00',
    reason: '',
  });
  const [attachment, setAttachment] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const selectedType = useMemo(
    () => types.find((tp) => tp.id === form.leave_type_id) || null,
    [types, form.leave_type_id],
  );
  const durationType = (selectedType?.duration_type || 'day').toLowerCase();
  const requiresDocument = Boolean(selectedType?.require_supporting_document);

  useEffect(() => {
    api
      .listLeaveTypes(true)
      .then((res) => setTypes(res.leave_types.filter((tp) => tp.is_active !== false)))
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
      if (requiresDocument && !attachment) {
        setError(t('leaves.supportingDocumentRequired'));
        setSubmitting(false);
        return;
      }
      let documentId: string | undefined;
      if (attachment) {
        const uploaded = await api.uploadDocument({
          file: attachment,
          title: attachment.name,
          document_type: 'other',
          notes: 'Leave supporting document',
        });
        documentId = uploaded.document.id;
      }
      const payload: {
        leave_type_id: string;
        from_date: string;
        to_date: string;
        reason?: string;
        half_day_period?: string;
        start_time?: string;
        end_time?: string;
        document_id?: string;
      } = {
        leave_type_id: form.leave_type_id,
        from_date: form.from_date,
        to_date: durationType === 'day' ? form.to_date || form.from_date : form.from_date,
        reason: form.reason || undefined,
        document_id: documentId,
      };
      if (durationType === 'half_day') {
        payload.half_day_period = form.half_day_period;
      }
      if (durationType === 'hours') {
        payload.start_time = form.start_time;
        payload.end_time = form.end_time;
      }
      const res = await api.createLeaveRequest(payload);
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
              onChange={(e) => {
                setForm({ ...form, leave_type_id: e.target.value });
                setAttachment(null);
              }}
              options={[
                { value: '', label: '-' },
                ...types.map((tp) => ({ value: tp.id, label: tp.name_en })),
              ]}
              required
            />

            {durationType === 'day' && (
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
            )}

            {durationType === 'half_day' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  type="date"
                  label={t('leaves.date')}
                  value={form.from_date}
                  onChange={(e) =>
                    setForm({ ...form, from_date: e.target.value, to_date: e.target.value })
                  }
                  required
                />
                <Select
                  label={t('leaves.halfDayPeriod')}
                  value={form.half_day_period}
                  onChange={(e) => setForm({ ...form, half_day_period: e.target.value })}
                  options={[
                    { value: 'am', label: t('leaves.halfDayAm') },
                    { value: 'pm', label: t('leaves.halfDayPm') },
                  ]}
                  required
                />
              </div>
            )}

            {durationType === 'hours' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  type="date"
                  label={t('leaves.date')}
                  value={form.from_date}
                  onChange={(e) =>
                    setForm({ ...form, from_date: e.target.value, to_date: e.target.value })
                  }
                  required
                />
                <Input
                  type="time"
                  label={t('leaves.startTime')}
                  value={form.start_time}
                  onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                  required
                />
                <Input
                  type="time"
                  label={t('leaves.endTime')}
                  value={form.end_time}
                  onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                  required
                />
              </div>
            )}

            {!selectedType && (
              <p className="text-xs text-foreground-muted">{t('leaves.selectTypeFirst')}</p>
            )}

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

            {requiresDocument && (
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">
                  {t('leaves.supportingDocument')} *
                </label>
                <input
                  type="file"
                  className="block w-full text-sm text-foreground file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-primary file:text-white file:text-sm file:font-medium cursor-pointer"
                  required
                  onChange={(e) => setAttachment(e.target.files?.[0] || null)}
                />
                <p className="text-xs text-foreground-muted mt-1.5">
                  {t('leaves.supportingDocumentHint')}
                </p>
              </div>
            )}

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
          <Button type="submit" loading={submitting} disabled={!form.leave_type_id}>
            {t('common.submit')}
          </Button>
        </div>
      </form>
    </div>
  );
}
