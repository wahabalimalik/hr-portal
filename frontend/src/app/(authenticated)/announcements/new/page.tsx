'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { Breadcrumb } from '@/components/ui';
import { AnnouncementForm } from '../AnnouncementForm';

export default function NewAnnouncementPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';

  useEffect(() => {
    if (user && !isAdmin) router.replace('/announcements');
  }, [user, isAdmin, router]);

  if (!user || !isAdmin) return null;

  return (
    <div className="space-y-4">
      <Breadcrumb
        items={[
          { label: t('nav.announcements'), href: '/announcements' },
          { label: t('announcements.newAnnouncement') },
        ]}
      />
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-foreground">
          {t('announcements.newAnnouncement')}
        </h1>
        <Link
          href="/announcements"
          className="text-sm text-foreground-muted hover:text-primary transition-colors"
        >
          {t('common.back')}
        </Link>
      </div>

      <AnnouncementForm mode="create" />
    </div>
  );
}
