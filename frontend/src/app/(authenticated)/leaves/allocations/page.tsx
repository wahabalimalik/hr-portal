'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import {
  AccrualPlan,
  LeaveAllocation,
  LeaveType,
  ServerNotRespondingError,
  api,
} from '@/lib/api';
import { Badge, Button, Card, Input, LoadingSpinner, Modal, Select } from '@/components/ui';

function statusLabel(status: string, t: (k: never) => string) {
  const map: Record<string, string> = {
    draft: 'leaves.stateDraft',
    confirm: 'leaves.stateConfirm',
    validate: 'leaves.stateValidate',
    refuse: 'leaves.stateRefuse',
    cancel: 'leaves.stateCancel',
    pending: 'leaves.stateConfirm',
    approved: 'leaves.stateValidate',
    refused: 'leaves.stateRefuse',
    cancelled: 'leaves.stateCancel',
  };
  return t((map[status] || 'common.status') as never);
}

function statusVariant(s: string) {
  if (s === 'validate' || s === 'approved') return 'success' as const;
  if (s === 'confirm' || s === 'pending' || s === 'draft') return 'warning' as const;
  if (s === 'refuse' || s === 'refused' || s === 'cancel' || s === 'cancelled')
    return 'danger' as const;
  return 'default' as const;
}

export default function AllocationsPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin =
    user?.role === 'admin' || user?.role === 'manager' || Boolean(user?.is_superuser);

  const [allocations, setAllocations] = useState<LeaveAllocation[]>([]);
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [plans, setPlans] = useState<AccrualPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [requestOpen, setRequestOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    leave_type_id: '',
    allocation_type: 'regular',
    accrual_plan_id: '',
    number_of_days: '0',
    start_date: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  const requestableTypes = useMemo(
    () => types.filter((lt) => lt.is_active !== false && lt.allow_employee_allocation_request),
    [types],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [allocRes, typeRes, planRes] = await Promise.all([
        api.listAllocations(),
        api.listLeaveTypes(true),
        api.listAccrualPlans().catch(() => ({ accrual_plans: [] as AccrualPlan[] })),
      ]);
      setAllocations(allocRes.allocations);
      setTypes(typeRes.leave_types);
      setPlans(planRes.accrual_plans);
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

  const openRequest = () => {
    setError('');
    setForm({
      leave_type_id: requestableTypes[0]?.id || '',
      allocation_type: 'regular',
      accrual_plan_id: '',
      number_of_days: '0',
      start_date: new Date().toISOString().slice(0, 10),
      notes: '',
    });
    setRequestOpen(true);
  };

  const submitRequest = async () => {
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
      setRequestOpen(false);
      setMessage(t('leaves.requestAllocation'));
      router.push(`/leaves/allocations/${res.allocation.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const runAccruals = async () => {
    setMessage('');
    try {
      const res = await api.runAccruals();
      setMessage(
        `Accruals posted: ${res.total_posted} period(s) across ${res.allocations_processed} allocation(s)`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const runCarryOver = async () => {
    const year = new Date().getFullYear();
    setMessage('');
    try {
      const res = await api.runCarryOver(year - 1, year);
      setMessage(`Carry-over total: ${res.total_carried} day(s)`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            {t('leaves.allocationsTitle')}
          </h1>
          <p className="text-sm text-foreground-muted mt-1 max-w-2xl">
            {t('leaves.allocationsDesc')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <>
              <Button variant="secondary" onClick={runAccruals}>
                {t('leaves.runAccruals')}
              </Button>
              <Button variant="secondary" onClick={runCarryOver}>
                {t('leaves.runCarryOver')}
              </Button>
              <Link href="/leaves/allocations/new">
                <Button>{t('leaves.addAllocation')}</Button>
              </Link>
            </>
          )}
          <Button
            variant={isAdmin ? 'secondary' : 'primary'}
            onClick={openRequest}
            disabled={requestableTypes.length === 0}
          >
            {t('leaves.requestAllocation')}
          </Button>
        </div>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-success/10 text-success text-sm">{message}</div>
      )}
      {error && !requestOpen && (
        <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
      )}
      {!isAdmin && requestableTypes.length === 0 && !loading && (
        <div className="p-3 rounded-lg bg-background-secondary text-foreground-muted text-sm">
          {t('leaves.noRequestableTypes')}
        </div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : allocations.length === 0 ? (
        <Card>
          <p className="text-foreground-muted">{t('leaves.emptyAllocations')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {isAdmin && (
              <Link href="/leaves/allocations/new">
                <Button>{t('leaves.addAllocation')}</Button>
              </Link>
            )}
            <Button onClick={openRequest} disabled={requestableTypes.length === 0}>
              {t('leaves.requestAllocation')}
            </Button>
          </div>
        </Card>
      ) : (
        <Card padding="none">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-card-border text-foreground-muted">
                  {isAdmin && <th className="p-3 text-start">{t('employees.fullName')}</th>}
                  <th className="p-3 text-start">{t('leaves.leaveType')}</th>
                  <th className="p-3 text-start">{t('leaves.allocationType')}</th>
                  <th className="p-3 text-start">{t('leaves.startDate')}</th>
                  <th className="p-3 text-start">{t('common.status')}</th>
                </tr>
              </thead>
              <tbody>
                {allocations.map((a) => (
                  <tr
                    key={a.id}
                    className="border-b border-card-border last:border-b-0 cursor-pointer hover:bg-background-secondary/60"
                    onClick={() => router.push(`/leaves/allocations/${a.id}`)}
                  >
                    {isAdmin && <td className="p-3 font-medium">{a.employee_name}</td>}
                    <td className="p-3">{a.leave_type_name}</td>
                    <td className="p-3">
                      {a.allocation_type === 'accrual'
                        ? `${t('leaves.accrual')}${a.accrual_plan_name ? ` · ${a.accrual_plan_name}` : ''}`
                        : `${t('leaves.regular')} (${a.number_of_days})`}
                    </td>
                    <td className="p-3">{a.start_date}</td>
                    <td className="p-3">
                      <Badge variant={statusVariant(a.status)} size="sm">
                        {statusLabel(a.status, t)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        isOpen={requestOpen}
        onClose={() => setRequestOpen(false)}
        title={t('leaves.requestAllocation')}
        size="md"
      >
        <div className="space-y-4">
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
            <Button variant="secondary" onClick={() => setRequestOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={submitRequest}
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
      </Modal>
    </div>
  );
}
