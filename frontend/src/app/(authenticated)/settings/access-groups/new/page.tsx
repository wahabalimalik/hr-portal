'use client';

import Link from 'next/link';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { Button, FormView } from '@/components/ui';
import { AccessGroupForm } from '../AccessGroupForm';

export default function NewAccessGroupPage() {
  const { t } = useTranslation();

  return (
    <FormView
      title={t('common.create')}
      breadcrumbs={[
        { label: t('settings.accessGroupsTitle'), href: '/settings/access-groups' },
        { label: t('common.create') },
      ]}
      actions={
        <Link href="/settings/access-groups">
          <Button variant="secondary">{t('common.back')}</Button>
        </Link>
      }
    >
      <AccessGroupForm mode="create" />
    </FormView>
  );
}
