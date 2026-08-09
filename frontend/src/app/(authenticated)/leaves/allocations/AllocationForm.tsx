'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import {
  AccrualPlan,
  AllocationStatus,
  Employee,
  LeaveAllocation,
  LeaveType,
  api,
} from '@/lib/api';
import { Badge, Button, Card, Input, Select } from '@/components/ui';

type FormState = {
  name: string;
  employee_id: string;
  leave_type_id: string;
  allocation_type: string;
  accrual_plan_id: string;
  number_of_days: string;
  start_date: string;
  end_date: string;
  notes: string;
};

const emptyForm = (): FormState => ({
  name: '',
  employee_id: '',
  leave_type_id: '',
  allocation_type: 'accrual',
  accrual_plan_id: '',
  number_of_days: '0',
  start_date: new Date().toISOString().slice(0, 10),
  end_date: '',
  notes: '',
});

function toForm(a: LeaveAllocation): FormState {
  return {
    name: a.name || '',
    employee_id: a.employee_id,
    leave_type_id: a.leave_type_id,
    allocation_type: a.allocation_type || 'regular',
    accrual_plan_id: a.accrual_plan_id || '',
    number_of_days: String(a.number_of_days ?? 0),
    start_date: a.start_date?.slice(0, 10) || '',
    end_date: a.end_date?.slice(0, 10) || '',
    notes: a.notes || '',
  };
}

const PIPELINE: AllocationStatus[] = ['draft', 'confirm', 'validate'];

function statusLabelKey(status: AllocationStatus): string {
  switch (status) {
    case 'draft':
      return 'leaves.stateDraft';
    case 'confirm':
      return 'leaves.stateConfirm';
    case 'validate':
      return 'leaves.stateValidate';
    case 'refuse':
      return 'leaves.stateRefuse';
    case 'cancel':
      return 'leaves.stateCancel';
    default:
      return 'common.status';
  }
}

function statusVariant(
  status: AllocationStatus,
): 'success' | 'warning' | 'danger' | 'default' | 'info' {
  if (status === 'validate') return 'success';
  if (status === 'confirm') return 'warning';
  if (status === 'refuse' || status === 'cancel') return 'danger';
  return 'info';
}

interface Props {
  mode: 'create' | 'edit';
  allocation?: LeaveAllocation;
  onAllocationChange?: (allocation: LeaveAllocation) => void;
}

export function AllocationForm({ mode, allocation, onAllocationChange }: Props) {
  const { t } = useTranslation();
  const router = useRouter();

  const [form, setForm] = useState<FormState>(() =>
    allocation ? toForm(allocation) : emptyForm(),
  );
  const [status, setStatus] = useState<AllocationStatus>(allocation?.status || 'draft');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [plans, setPlans] = useState<AccrualPlan[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [workflowBusy, setWorkflowBusy] = useState(false);
  const [error, setError] = useState('');

  const editable = mode === 'create' || status === 'draft';

  useEffect(() => {
    Promise.all([
      api.listEmployees({ limit: 200 }),
      api.listLeaveTypes(),
      api.listAccrualPlans(),
    ])
      .then(([empRes, typeRes, planRes]) => {
        setEmployees(empRes.employees);
        setTypes(typeRes.leave_types);
        setPlans(planRes.accrual_plans);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (allocation) {
      setForm(toForm(allocation));
      setStatus(allocation.status || 'draft');
    }
  }, [allocation]);

  const payload = () => ({
    name: form.name || undefined,
    employee_id: form.employee_id,
    leave_type_id: form.leave_type_id,
    allocation_type: form.allocation_type,
    accrual_plan_id:
      form.allocation_type === 'accrual' ? form.accrual_plan_id || undefined : undefined,
    number_of_days: Number(form.number_of_days) || 0,
    start_date: form.start_date,
    end_date: form.end_date || undefined,
    notes: form.notes || undefined,
  });

  const canSave =
    !!form.employee_id &&
    !!form.leave_type_id &&
    !!form.start_date &&
    (form.allocation_type !== 'accrual' || !!form.accrual_plan_id);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave || !editable) return;
    setSubmitting(true);
    setError('');
    try {
      if (mode === 'create') {
        const res = await api.createAllocation(payload());
        router.push(`/leaves/allocations/${res.allocation.id}`);
      } else if (allocation) {
        const res = await api.updateAllocation(allocation.id, payload());
        setStatus(res.allocation.status);
        onAllocationChange?.(res.allocation);
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const runWorkflow = async (
    action: 'confirm' | 'approve' | 'refuse' | 'cancel' | 'draft',
  ) => {
    if (!allocation) return;
    setWorkflowBusy(true);
    setError('');
    try {
      // Persist draft edits before leaving draft via confirm/approve
      if (editable && (action === 'confirm' || action === 'approve')) {
        await api.updateAllocation(allocation.id, payload());
      }
      const fn = {
        confirm: api.confirmAllocation,
        approve: api.approveAllocation,
        refuse: api.refuseAllocation,
        cancel: api.cancelAllocation,
        draft: api.resetAllocationToDraft,
      }[action];
      const res = await fn(allocation.id);
      setStatus(res.allocation.status);
      onAllocationChange?.(res.allocation);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setWorkflowBusy(false);
    }
  };

  const pipelineIndex = PIPELINE.indexOf(status as (typeof PIPELINE)[number]);
  const showTerminal = status === 'refuse' || status === 'cancel';

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Odoo-style statusbar */}
      <Card padding="sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1">
            {showTerminal ? (
              <Badge variant={statusVariant(status)} size="md">
                {t(statusLabelKey(status) as never)}
              </Badge>
            ) : (
              PIPELINE.map((step, idx) => {
                const active = status === step;
                const done = pipelineIndex > idx;
                return (
                  <div key={step} className="flex items-center gap-1">
                    {idx > 0 && (
                      <span className="px-1 text-foreground-muted text-xs">›</span>
                    )}
                    <span
                      className={`
                        px-3 py-1 rounded-md text-xs font-medium border
                        ${
                          active
                            ? 'bg-primary text-white border-primary'
                            : done
                              ? 'bg-success/15 text-success border-success/30'
                              : 'bg-background-secondary text-foreground-muted border-card-border'
                        }
                      `}
                    >
                      {t(statusLabelKey(step) as never)}
                    </span>
                  </div>
                );
              })
            )}
            {allocation?.approval_stage && (status === 'confirm' || status === 'draft') && (
              <Badge variant="info" size="sm" className="ms-2">
                {allocation.approval_stage === 'officer_pending'
                  ? t('leaves.stageOfficerPending')
                  : t('leaves.stageApproverPending')}
              </Badge>
            )}
          </div>

          {mode === 'edit' && allocation && (
            <div className="flex flex-wrap gap-2">
              {status === 'draft' && (
                <>
                  <Button
                    size="sm"
                    onClick={() => runWorkflow('confirm')}
                    loading={workflowBusy}
                    disabled={!canSave}
                  >
                    {t('leaves.confirmAllocation')}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => runWorkflow('approve')}
                    loading={workflowBusy}
                    disabled={!canSave}
                  >
                    {t('leaves.approveAllocation')}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => runWorkflow('cancel')}
                    loading={workflowBusy}
                  >
                    {t('leaves.cancelAllocation')}
                  </Button>
                </>
              )}
              {status === 'confirm' && (
                <>
                  <Button
                    size="sm"
                    onClick={() => runWorkflow('approve')}
                    loading={workflowBusy}
                  >
                    {t('leaves.approveAllocation')}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => runWorkflow('refuse')}
                    loading={workflowBusy}
                  >
                    {t('leaves.refuseAllocation')}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => runWorkflow('draft')}
                    loading={workflowBusy}
                  >
                    {t('leaves.resetToDraft')}
                  </Button>
                </>
              )}
              {(status === 'refuse' || status === 'cancel') && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => runWorkflow('draft')}
                  loading={workflowBusy}
                >
                  {t('leaves.resetToDraft')}
                </Button>
              )}
            </div>
          )}
        </div>
        {mode === 'create' && (
          <p className="text-xs text-foreground-muted mt-2">
            {t('leaves.stateDraft')} — {t('leaves.draftOnlyEdit')}
          </p>
        )}
      </Card>

      <form onSubmit={save} className="space-y-6">
        <Card>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              disabled={!editable}
              placeholder="Optional"
            />
            <Select
              label={t('employees.title')}
              value={form.employee_id}
              onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
              disabled={!editable}
              options={[
                { value: '', label: '-' },
                ...employees.map((e) => ({
                  value: e.id,
                  label: `${e.full_name} (${e.employee_code})`,
                })),
              ]}
            />
            <Select
              label={t('leaves.leaveType')}
              value={form.leave_type_id}
              onChange={(e) => setForm({ ...form, leave_type_id: e.target.value })}
              disabled={!editable}
              options={[
                { value: '', label: '-' },
                ...types.map((lt) => ({ value: lt.id, label: lt.name_en })),
              ]}
            />
            <Select
              label={t('leaves.allocationType')}
              value={form.allocation_type}
              onChange={(e) => setForm({ ...form, allocation_type: e.target.value })}
              disabled={!editable}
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
                disabled={!editable}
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
                disabled={!editable}
              />
            )}
            <Input
              type="date"
              label={t('leaves.startDate')}
              value={form.start_date}
              onChange={(e) => setForm({ ...form, start_date: e.target.value })}
              disabled={!editable}
              required
            />
            <Input
              type="date"
              label={t('leaves.endDate')}
              value={form.end_date}
              onChange={(e) => setForm({ ...form, end_date: e.target.value })}
              disabled={!editable}
            />
            <div className="sm:col-span-2">
              <Input
                label={t('settings.groupDescription')}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                disabled={!editable}
              />
            </div>
          </div>
          {!editable && (
            <p className="text-xs text-foreground-muted mt-4">{t('leaves.draftOnlyEdit')}</p>
          )}
          {allocation?.last_accrual_date && status === 'validate' && (
            <p className="text-xs text-foreground-muted mt-2">
              last accrual: {allocation.last_accrual_date}
              {allocation.accrued_this_year != null
                ? ` · accrued this year: ${allocation.accrued_this_year}`
                : ''}
            </p>
          )}
        </Card>

        {error && (
          <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
        )}

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => router.push('/leaves/allocations')}
          >
            {t('common.back')}
          </Button>
          {editable && (
            <Button type="submit" loading={submitting} disabled={!canSave}>
              {t('common.save')}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
