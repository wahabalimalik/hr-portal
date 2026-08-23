'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { AccrualPlan, LeaveType, api } from '@/lib/api';
import { Button, Card, FormView, Input, Select } from '@/components/ui';

export default function RequestAllocationPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [plans, setPlans] = useState<AccrualPlan[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    leave_type_id: '',
    allocation_type: 'regular',
    accrual_plan_id: '',
    number_of_days: '0',
    start_date: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  useEffect(() => {
    Promise.all([
      api.listLeaveTypes(true),
      api.listAccrualPlans().catch(() => ({ accrual_plans: [] as AccrualPlan[] })),
    ]).then(([typeRes, planRes]) => {
      const requestable = typeRes.leave_types.filter(
        (lt) => lt.is_active !== false && lt.allow_employee_allocation_request,
      );
      setTypes(requestable);
      setPlans(planRes.accrual_plans);
      if (requestable[0]) {
        setForm((prev) => ({ ...prev, leave_type_id: requestable[0].id }));
      }
    });
  }, []);

  const requestableTypes = useMemo(() => types, [types]);

  const submit = async () => {
    if (!form.leave_type_id || !form.start_date) return;
    if (form.allocation_type === 'accrual' && !form.accrual_plan_id) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await api.requestAllocation({
        leave_type_id: form.leave_type_id,
        allocation_type: form.allocation_type,
        accrual_plan_id:
          form.allocation_type === 'accrual' ? form.accrual_plan_id || undefined : undefined,
        number_of_days:
          form.allocation_type === 'regular' ? Number(form.number_of_days) || 0 : undefined,
        start_date: form.start_date,
        notes: form.notes || undefined,
      });
      router.push(`/leaves/allocations/${res.allocation.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormView
      title={t('leaves.requestAllocation')}
      breadcrumbs={[
        { label: t('leaves.allocationsTitle'), href: '/leaves/allocations' },
        { label: t('leaves.requestAllocation') },
      ]}
      actions={
        <Link href="/leaves/allocations">
          <Button variant="secondary">{t('common.back')}</Button>
        </Link>
      }
    >
      <Card>
        <div className="space-y-4 max-w-xl">
          <p className="text-sm text-foreground-muted">{t('leaves.requestAllocationDesc')}</p>
          {requestableTypes.length === 0 ? (
            <p className="text-sm text-danger">{t('leaves.noRequestableTypes')}</p>
          ) : (
            <>
              <Select
                label={t('leaves.leaveType')}
                value={form.leave_type_id}
                onChange={(e) => setForm({ ...form, leave_type_id: e.target.value })}
                options={requestableTypes.map((lt) => ({
                  value: lt.id,
                  label: lt.name_en,
                }))}
              />
              <Select
                label={t('leaves.allocationType')}
                value={form.allocation_type}
                onChange={(e) => setForm({ ...form, allocation_type: e.target.value })}
                options={[
                  { value: 'regular', label: t('leaves.regular') },
                  { value: 'accrual', label: t('leaves.accrual') },
                ]}
              />
              {form.allocation_type === 'accrual' ? (
                <Select
                  label={t('leaves.accrualPlan')}
                  value={form.accrual_plan_id}
                  onChange={(e) => setForm({ ...form, accrual_plan_id: e.target.value })}
                  options={[
                    { value: '', label: '-' },
                    ...plans.map((p) => ({ value: p.id, label: p.name })),
                  ]}
                />
              ) : (
                <Input
                  type="number"
                  label={t('leaves.numberOfDays')}
                  value={form.number_of_days}
                  onChange={(e) => setForm({ ...form, number_of_days: e.target.value })}
                />
              )}
              <Input
                type="date"
                label={t('leaves.startDate')}
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
              />
              <Input
                label={t('settings.groupDescription')}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </>
          )}
          {error && (
            <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => router.push('/leaves/allocations')}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={submit}
              loading={submitting}
              disabled={
                requestableTypes.length === 0 ||
                !form.leave_type_id ||
                (form.allocation_type === 'accrual' && !form.accrual_plan_id)
              }
            >
              {t('common.submit')}
            </Button>
          </div>
        </div>
      </Card>
    </FormView>
  );
}
