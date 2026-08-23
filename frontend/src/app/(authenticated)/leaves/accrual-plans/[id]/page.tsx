'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { AccrualPlan, ServerNotRespondingError, api } from '@/lib/api';
import { Breadcrumb, Button, Card, FormActionPanel, LoadingSpinner } from '@/components/ui';
import { AccrualPlanForm } from '../AccrualPlanForm';

export default function AccrualPlanFormPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [plan, setPlan] = useState<AccrualPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await api.getAccrualPlan(params.id);
      setPlan(res.accrual_plan);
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
  if (notFound || !plan) {
    return (
      <Card>
        <p className="text-foreground-muted">{t('leaves.emptyPlans')}</p>
        <div className="mt-4">
          <Link href="/leaves/accrual-plans">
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
          { label: t('leaves.plansTitle'), href: '/leaves/accrual-plans' },
          { label: plan.name },
        ]}
      />
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-bold text-foreground">{t('leaves.editPlan')}</h1>
        <div className="flex items-center gap-2">
          <FormActionPanel />
          <Link href="/leaves/accrual-plans">
            <Button variant="secondary">{t('common.back')}</Button>
          </Link>
        </div>
      </div>
      <AccrualPlanForm mode="edit" plan={plan} />
    </div>
  );
}
