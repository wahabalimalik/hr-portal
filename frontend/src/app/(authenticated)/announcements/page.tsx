'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, Announcement, ServerNotRespondingError } from '@/lib/api';
import { Button, Card, LoadingSpinner } from '@/components/ui';

export default function AnnouncementsPage() {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';

  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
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

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-foreground">
          {t('announcements.title')}
        </h1>
        {isAdmin && (
          <Link href="/announcements/new">
            <Button>{t('announcements.newAnnouncement')}</Button>
          </Link>
        )}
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
              <Card
                key={a.id}
                hover
                onClick={() => router.push(`/announcements/${a.id}`)}
              >
                <h3 className="text-lg font-semibold text-foreground">{title}</h3>
                <p className="text-sm text-foreground-muted mt-2 whitespace-pre-line line-clamp-3">
                  {body}
                </p>
                <p className="text-xs text-foreground-muted mt-3">
                  {t('announcements.publishedAt')}: {a.published_at?.slice(0, 10)}
                </p>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
