'use client';

import Link from 'next/link';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { Button, FormView } from '@/components/ui';
import { HolidayForm } from '../HolidayForm';

export default function NewHolidayPage() {
  const { t } = useTranslation();

  return (
    <FormView
      title={t('common.create')}
      breadcrumbs={[
        { label: t('settings.publicHolidaysTitle'), href: '/settings/public-holidays' },
        { label: t('common.create') },
      ]}
      actions={
        <Link href="/settings/public-holidays">
          <Button variant="secondary">{t('common.back')}</Button>
        </Link>
      }
    >
      <HolidayForm mode="create" />
    </FormView>
  );
}
