'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { Breadcrumb } from '@/components/ui';
import { EmployeeForm } from '../EmployeeForm';

export default function NewEmployeePage() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';

  useEffect(() => {
    if (user && !isAdmin) router.replace('/employees');
  }, [user, isAdmin, router]);

  if (!user || !isAdmin) return null;

  return (
    <div className="space-y-4">
      <Breadcrumb
        items={[
          { label: t('nav.employees'), href: '/employees' },
          { label: t('employees.addEmployee') },
        ]}
      />
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-foreground">
          {t('employees.addEmployee')}
        </h1>
        <Link
          href="/employees"
          className="text-sm text-foreground-muted hover:text-primary transition-colors"
        >
          {t('common.back')}
        </Link>
      </div>

      <EmployeeForm mode="create" />
    </div>
  );
}
