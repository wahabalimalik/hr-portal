'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { LeaveType, ServerNotRespondingError, api } from '@/lib/api';
import { Button, Card, FormView, LoadingSpinner } from '@/components/ui';
import { LeaveTypeForm } from '../LeaveTypeForm';

export default function LeaveTypeFormPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [leaveType, setLeaveType] = useState<LeaveType | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await api.getLeaveType(params.id);
      setLeaveType(res.leave_type);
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
  if (notFound || !leaveType) {
    return (
      <Card>
        <p className="text-foreground-muted">{t('leaves.emptyTypes')}</p>
        <div className="mt-4">
          <Link href="/leaves/types">
            <Button variant="secondary">{t('common.back')}</Button>
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <FormView
      title={leaveType.name_en}
      breadcrumbs={[
        { label: t('leaves.typesTitle'), href: '/leaves/types' },
        { label: leaveType.name_en },
      ]}
      showActionPanel
      actions={
        <Link href="/leaves/types">
          <Button variant="secondary">{t('common.back')}</Button>
        </Link>
      }
    >
      <LeaveTypeForm mode="edit" leaveType={leaveType} />
    </FormView>
  );
}
