'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { LeaveAllocation, ServerNotRespondingError, api } from '@/lib/api';
import { Breadcrumb, Button, Card, FormActionPanel, LoadingSpinner } from '@/components/ui';
import { AllocationForm } from '../AllocationForm';

export default function AllocationFormPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [allocation, setAllocation] = useState<LeaveAllocation | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await api.getAllocation(params.id);
      setAllocation(res.allocation);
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
  if (notFound || !allocation) {
    return (
      <Card>
        <p className="text-foreground-muted">{t('leaves.emptyAllocations')}</p>
        <div className="mt-4">
          <Link href="/leaves/allocations">
            <Button variant="secondary">{t('common.back')}</Button>
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Breadcrumb
        items={[
          { label: t('leaves.allocationsTitle'), href: '/leaves/allocations' },
          { label: allocation.name || t('leaves.editAllocation') },
        ]}
      />
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-bold text-foreground">
          {allocation.name || t('leaves.editAllocation')}
        </h1>
        <div className="flex items-center gap-2">
          <FormActionPanel />
          <Link href="/leaves/allocations">
            <Button variant="secondary">{t('common.back')}</Button>
          </Link>
        </div>
      </div>
      <AllocationForm
        mode="edit"
        allocation={allocation}
        onAllocationChange={setAllocation}
      />
    </div>
  );
}
