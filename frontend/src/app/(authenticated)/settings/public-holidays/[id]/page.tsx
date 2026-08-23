'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { PublicHoliday, ServerNotRespondingError, api } from '@/lib/api';
import { Button, Card, FormView, LoadingSpinner } from '@/components/ui';
import { HolidayForm } from '../HolidayForm';

export default function HolidayFormPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [holiday, setHoliday] = useState<PublicHoliday | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await api.getPublicHoliday(params.id);
      setHoliday(res.public_holiday);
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

  if (loading) return <LoadingSpinner />;
  if (notFound || !holiday) {
    return (
      <Card>
        <p className="text-foreground-muted">{t('settings.emptyHolidays')}</p>
        <div className="mt-4">
          <Link href="/settings/public-holidays">
            <Button variant="secondary">{t('common.back')}</Button>
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <FormView
      title={holiday.name_en}
      breadcrumbs={[
        { label: t('settings.publicHolidaysTitle'), href: '/settings/public-holidays' },
        { label: holiday.name_en },
      ]}
      showActionPanel
      actions={
        <Link href="/settings/public-holidays">
          <Button variant="secondary">{t('common.back')}</Button>
        </Link>
      }
    >
      <HolidayForm mode="edit" holiday={holiday} />
    </FormView>
  );
}
