'use client';

import Link from 'next/link';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { Button, FormView } from '@/components/ui';
import { LeaveTypeForm } from '../LeaveTypeForm';

export default function NewLeaveTypePage() {
  const { t } = useTranslation();

  return (
    <FormView
      title={t('common.create')}
      breadcrumbs={[
        { label: t('leaves.typesTitle'), href: '/leaves/types' },
        { label: t('common.create') },
      ]}
      actions={
        <Link href="/leaves/types">
          <Button variant="secondary">{t('common.back')}</Button>
        </Link>
      }
    >
      <LeaveTypeForm mode="create" />
    </FormView>
  );
}
