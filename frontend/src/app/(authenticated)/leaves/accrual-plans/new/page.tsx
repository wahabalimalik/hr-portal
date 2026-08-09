'use client';

import Link from 'next/link';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { Breadcrumb } from '@/components/ui';
import { AccrualPlanForm } from '../AccrualPlanForm';

export default function NewAccrualPlanPage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      <Breadcrumb
        items={[
          { label: t('leaves.plansTitle'), href: '/leaves/accrual-plans' },
          { label: t('leaves.addPlan') },
        ]}
      />
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-foreground">{t('leaves.addPlan')}</h1>
        <Link
          href="/leaves/accrual-plans"
          className="text-sm text-foreground-muted hover:text-primary transition-colors"
        >
          {t('common.back')}
        </Link>
      </div>
      <AccrualPlanForm mode="create" />
    </div>
  );
}
