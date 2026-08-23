'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { AccessGroup, ServerNotRespondingError, api } from '@/lib/api';
import { Button, Card, FormView, LoadingSpinner } from '@/components/ui';
import { AccessGroupForm } from '../AccessGroupForm';

export default function AccessGroupFormPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [group, setGroup] = useState<AccessGroup | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await api.getAccessGroup(params.id);
      setGroup(res.access_group);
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
  if (notFound || !group) {
    return (
      <Card>
        <p className="text-foreground-muted">{t('settings.emptyGroups')}</p>
        <div className="mt-4">
          <Link href="/settings/access-groups">
            <Button variant="secondary">{t('common.back')}</Button>
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <FormView
      title={group.name}
      breadcrumbs={[
        { label: t('settings.accessGroupsTitle'), href: '/settings/access-groups' },
        { label: group.name },
      ]}
      showActionPanel
      actions={
        <Link href="/settings/access-groups">
          <Button variant="secondary">{t('common.back')}</Button>
        </Link>
      }
    >
      <AccessGroupForm mode="edit" group={group} />
    </FormView>
  );
}
