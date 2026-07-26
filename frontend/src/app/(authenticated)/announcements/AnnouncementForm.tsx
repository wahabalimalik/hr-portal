'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, Announcement } from '@/lib/api';
import { Button, Card, Input } from '@/components/ui';

type FormState = {
  title_en: string;
  title_ar: string;
  body_en: string;
  body_ar: string;
};

interface Props {
  mode: 'create' | 'edit';
  announcement?: Announcement;
}

export function AnnouncementForm({ mode, announcement }: Props) {
  const { t } = useTranslation();
  const router = useRouter();

  const [form, setForm] = useState<FormState>({
    title_en: announcement?.title_en || '',
    title_ar: announcement?.title_ar || '',
    body_en: announcement?.body_en || '',
    body_ar: announcement?.body_ar || '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      if (mode === 'create') {
        const res = await api.createAnnouncement(form);
        router.push(`/announcements/${res.announcement.id}`);
      } else if (announcement) {
        await api.updateAnnouncement(announcement.id, form);
        router.push(`/announcements/${announcement.id}`);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card>
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label={t('announcements.titleEn')}
              value={form.title_en}
              onChange={(e) => setForm({ ...form, title_en: e.target.value })}
              required
            />
            <Input
              label={t('announcements.titleAr')}
              value={form.title_ar}
              onChange={(e) => setForm({ ...form, title_ar: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">
              {t('announcements.bodyEn')}
            </label>
            <textarea
              className="w-full px-4 py-2.5 rounded-lg bg-input-bg text-foreground border border-input-border focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
              rows={6}
              value={form.body_en}
              onChange={(e) => setForm({ ...form, body_en: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">
              {t('announcements.bodyAr')}
            </label>
            <textarea
              className="w-full px-4 py-2.5 rounded-lg bg-input-bg text-foreground border border-input-border focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
              rows={6}
              value={form.body_ar}
              onChange={(e) => setForm({ ...form, body_ar: e.target.value })}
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
          onClick={() =>
            mode === 'edit' && announcement
              ? router.push(`/announcements/${announcement.id}`)
              : router.push('/announcements')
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
