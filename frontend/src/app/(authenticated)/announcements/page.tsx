'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, Announcement, ServerNotRespondingError } from '@/lib/api';
import { Button, Card, Input, LoadingSpinner, Modal } from '@/components/ui';

export default function AnnouncementsPage() {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';

  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ title_en: '', title_ar: '', body_en: '', body_ar: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.listAnnouncements(50);
      setItems(res.announcements);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await api.createAnnouncement(form);
      setModalOpen(false);
      setForm({ title_en: '', title_ar: '', body_en: '', body_ar: '' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (id: string) => {
    await api.deleteAnnouncement(id);
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-foreground">{t('announcements.title')}</h1>
        {isAdmin && <Button onClick={() => setModalOpen(true)}>{t('announcements.newAnnouncement')}</Button>}
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : items.length === 0 ? (
        <Card>
          <p className="text-foreground-muted">{t('announcements.empty')}</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((a) => {
            const title = locale === 'ar' && a.title_ar ? a.title_ar : a.title_en;
            const body = locale === 'ar' && a.body_ar ? a.body_ar : a.body_en;
            return (
              <Card key={a.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-semibold text-foreground">{title}</h3>
                    <p className="text-sm text-foreground-muted mt-2 whitespace-pre-line">{body}</p>
                    <p className="text-xs text-foreground-muted mt-3">
                      {t('announcements.publishedAt')}: {a.published_at?.slice(0, 10)}
                    </p>
                  </div>
                  {isAdmin && (
                    <Button size="sm" variant="danger" onClick={() => remove(a.id)}>
                      {t('common.delete')}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t('announcements.newAnnouncement')}
        size="lg"
      >
        <form onSubmit={submit} className="space-y-4">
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
              rows={4}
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
              rows={4}
              value={form.body_ar}
              onChange={(e) => setForm({ ...form, body_ar: e.target.value })}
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
