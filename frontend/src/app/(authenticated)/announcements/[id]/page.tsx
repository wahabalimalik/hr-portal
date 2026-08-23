'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, Announcement, ServerNotRespondingError } from '@/lib/api';
import {
  Breadcrumb,
  Button,
  Card,
  FormActionPanel,
  LoadingSpinner,
} from '@/components/ui';
import { AnnouncementForm } from '../AnnouncementForm';

export default function AnnouncementDetailPage() {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';

  const [item, setItem] = useState<Announcement | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await api.getAnnouncement(params.id);
      setItem(res.announcement);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) {
        router.push('/server-error');
        return;
      }
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [params?.id, router]);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async () => {
    if (!item) return;
    if (!confirm(`${t('common.delete')}?`)) return;
    setBusy(true);
    try {
      await api.deleteAnnouncement(item.id);
      router.push('/announcements');
      router.refresh();
    } catch (err) {
      console.error(err);
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner />;
  if (notFound || !item) {
    return (
      <Card>
        <p className="text-foreground-muted">Not found.</p>
        <div className="mt-4">
          <Link href="/announcements">
            <Button variant="secondary">{t('common.back')}</Button>
          </Link>
        </div>
      </Card>
    );
  }

  const title = locale === 'ar' && item.title_ar ? item.title_ar : item.title_en;
  const body = locale === 'ar' && item.body_ar ? item.body_ar : item.body_en;

  return (
    <div className="space-y-4">
      <Breadcrumb
        items={[
          { label: t('nav.announcements'), href: '/announcements' },
          { label: title },
        ]}
      />
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-foreground">{title}</h1>
        <div className="flex gap-2">
          <FormActionPanel
            actions={
              isAdmin
                ? [
                    {
                      key: 'edit',
                      label: t('common.edit'),
                      onClick: () => setEditing(true),
                    },
                    {
                      key: 'delete',
                      label: t('common.delete'),
                      onClick: remove,
                      danger: true,
                      disabled: busy,
                    },
                  ]
                : []
            }
          />
          <Link href="/announcements">
            <Button variant="secondary">{t('common.back')}</Button>
          </Link>
        </div>
      </div>

      {editing ? (
        <AnnouncementForm mode="edit" announcement={item} />
      ) : (
        <Card>
          <p className="text-sm text-foreground-muted">
            {t('announcements.publishedAt')}: {item.published_at?.slice(0, 10) || '-'}
          </p>
          <div className="mt-4 text-foreground whitespace-pre-line">{body}</div>
        </Card>
      )}
    </div>
  );
}
