'use client';

import Link from 'next/link';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { Breadcrumb } from '@/components/ui';
import { AllocationForm } from '../AllocationForm';

export default function NewAllocationPage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      <Breadcrumb
        items={[
          { label: t('leaves.allocationsTitle'), href: '/leaves/allocations' },
          { label: t('leaves.addAllocation') },
        ]}
      />
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-foreground">{t('leaves.addAllocation')}</h1>
        <Link
          href="/leaves/allocations"
          className="text-sm text-foreground-muted hover:text-primary transition-colors"
        >
          {t('common.back')}
        </Link>
      </div>
      <AllocationForm mode="create" />
    </div>
  );
}
