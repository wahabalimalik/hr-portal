'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { PublicHoliday, api } from '@/lib/api';
import { Button, Card, Input } from '@/components/ui';

type FormState = {
  name_en: string;
  name_ar: string;
  date: string;
  is_active: boolean;
};

interface Props {
  mode: 'create' | 'edit';
  holiday?: PublicHoliday;
}

export function HolidayForm({ mode, holiday }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const [form, setForm] = useState<FormState>({
    name_en: holiday?.name_en || '',
    name_ar: holiday?.name_ar || '',
    date: holiday?.date?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    is_active: holiday?.is_active ?? true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (!form.name_en.trim() || !form.date) return;
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        name_en: form.name_en.trim(),
        name_ar: form.name_ar.trim() || undefined,
        date: form.date,
        is_active: form.is_active,
      };
      if (mode === 'edit' && holiday) {
        await api.updatePublicHoliday(holiday.id, payload);
        router.push(`/settings/public-holidays/${holiday.id}`);
      } else {
        const res = await api.createPublicHoliday(payload);
        router.push(`/settings/public-holidays/${res.public_holiday.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async () => {
    if (!holiday || !confirm(t('settings.deleteHolidayConfirm'))) return;
    try {
      await api.deletePublicHoliday(holiday.id);
      router.push('/settings/public-holidays');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Card>
      <div className="space-y-4 max-w-xl">
        <Input
          label={t('settings.holidayNameEn')}
          value={form.name_en}
          onChange={(e) => setForm({ ...form, name_en: e.target.value })}
          required
        />
        <Input
          label={t('settings.holidayNameAr')}
          value={form.name_ar}
          onChange={(e) => setForm({ ...form, name_ar: e.target.value })}
        />
        <Input
          type="date"
          label={t('settings.holidayDate')}
          value={form.date}
          onChange={(e) => setForm({ ...form, date: e.target.value })}
          required
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
          />
          {t('settings.active')}
        </label>
        {error && (
          <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
        )}
        <div className="flex justify-end gap-2 flex-wrap">
          {mode === 'edit' && (
            <Button variant="danger" onClick={remove}>
              {t('common.delete')}
            </Button>
          )}
          <Button variant="secondary" onClick={() => router.push('/settings/public-holidays')}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={save}
            loading={submitting}
            disabled={!form.name_en.trim() || !form.date}
          >
            {t('common.save')}
          </Button>
        </div>
      </div>
    </Card>
  );
}
