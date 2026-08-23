'use client';

import Link from 'next/link';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { Button, FormView } from '@/components/ui';
import { UserForm } from '../UserForm';

export default function NewUserPage() {
  const { t } = useTranslation();

  return (
    <FormView
      title={t('common.create')}
      breadcrumbs={[
        { label: t('settings.usersTitle'), href: '/settings/users' },
        { label: t('common.create') },
      ]}
      actions={
        <Link href="/settings/users">
          <Button variant="secondary">{t('common.back')}</Button>
        </Link>
      }
    >
      <UserForm mode="create" />
    </FormView>
  );
}
