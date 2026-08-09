'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { AccrualPlan, ServerNotRespondingError, api } from '@/lib/api';
import { Badge, Button, Card, LoadingSpinner } from '@/components/ui';

export default function AccrualPlansPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const [plans, setPlans] = useState<AccrualPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listAccrualPlans();
      setPlans(res.accrual_plans);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
      else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async (plan: AccrualPlan, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm(t('common.delete') + '?')) return;
    try {
      await api.deleteAccrualPlan(plan.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t('leaves.plansTitle')}</h1>
          <p className="text-sm text-foreground-muted mt-1 max-w-2xl">{t('leaves.plansDesc')}</p>
        </div>
        <Link href="/leaves/accrual-plans/new">
          <Button>{t('leaves.addPlan')}</Button>
        </Link>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : plans.length === 0 ? (
        <Card>
          <p className="text-foreground-muted">{t('leaves.emptyPlans')}</p>
          <div className="mt-4">
            <Link href="/leaves/accrual-plans/new">
              <Button>{t('leaves.addPlan')}</Button>
            </Link>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {plans.map((plan) => (
            <Card
              key={plan.id}
              hover
              onClick={() => router.push(`/leaves/accrual-plans/${plan.id}`)}
            >
              <div className="flex justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-foreground">{plan.name}</h2>
                  {plan.description && (
                    <p className="text-sm text-foreground-muted mt-1">{plan.description}</p>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={(e) => {
                      e.stopPropagation();
                      router.push(`/leaves/accrual-plans/${plan.id}`);
                    }}
                  >
                    {t('common.edit')}
                  </Button>
                  <Button size="sm" variant="danger" onClick={(e) => remove(plan, e)}>
                    {t('common.delete')}
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                <Badge size="sm">{plan.accrued_gain_time}</Badge>
                <Badge size="sm" variant="warning">
                  {t('leaves.milestones')}: {plan.milestone_count ?? plan.milestones.length}
                </Badge>
                <Badge size="sm" variant={plan.is_active ? 'success' : 'danger'}>
                  {plan.is_active ? t('leaves.isActive') : t('settings.inactive')}
                </Badge>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
