'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { AccrualMilestone, AccrualPlan, api } from '@/lib/api';
import { Button, Card, Input, Select } from '@/components/ui';

type PlanForm = {
  name: string;
  description: string;
  accrued_gain_time: string;
  based_on_worked_time: boolean;
  carry_over_time: string;
  carry_over_month: number | null;
  carry_over_day: number | null;
  seniority_from: string;
  is_active: boolean;
  milestones: AccrualMilestone[];
};

export const emptyMilestone = (sequence = 10): AccrualMilestone => ({
  name: 'Standard rate',
  sequence,
  milestone_start: 'immediate',
  after_value: 0,
  after_unit: 'years',
  accrual_amount: 2,
  frequency: 'monthly',
  frequency_day: 1,
  frequency_day_2: 15,
  frequency_month: 1,
  frequency_month_2: 7,
  yearly_cap: 24,
  balance_cap: 40,
  carry_over_policy: 'limited',
  carry_over_limit: 10,
  carry_over_validity_value: null,
  carry_over_validity_unit: 'months',
});

export const emptyPlan = (): PlanForm => ({
  name: '',
  description: '',
  accrued_gain_time: 'end_of_period',
  based_on_worked_time: false,
  carry_over_time: 'start_of_year',
  carry_over_month: 1,
  carry_over_day: 1,
  seniority_from: 'allocation_date',
  is_active: true,
  milestones: [emptyMilestone()],
});

function toForm(plan: AccrualPlan): PlanForm {
  return {
    name: plan.name,
    description: plan.description || '',
    accrued_gain_time: plan.accrued_gain_time,
    based_on_worked_time: plan.based_on_worked_time,
    carry_over_time: plan.carry_over_time,
    carry_over_month: plan.carry_over_month ?? 1,
    carry_over_day: plan.carry_over_day ?? 1,
    seniority_from: plan.seniority_from || 'allocation_date',
    is_active: plan.is_active,
    milestones: plan.milestones.length ? plan.milestones : [emptyMilestone()],
  };
}

interface Props {
  mode: 'create' | 'edit';
  plan?: AccrualPlan;
}

export function AccrualPlanForm({ mode, plan }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const [form, setForm] = useState<PlanForm>(() => (plan ? toForm(plan) : emptyPlan()));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const updateMilestone = (idx: number, patch: Partial<AccrualMilestone>) => {
    setForm((prev) => ({
      ...prev,
      milestones: prev.milestones.map((m, i) => (i === idx ? { ...m, ...patch } : m)),
    }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      if (mode === 'create') {
        const res = await api.createAccrualPlan(form);
        router.push(`/leaves/accrual-plans/${res.accrual_plan.id}`);
      } else if (plan) {
        await api.updateAccrualPlan(plan.id, form);
        router.push(`/leaves/accrual-plans/${plan.id}`);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const del = async () => {
    if (!plan) return;
    if (!confirm(`${t('common.delete')}?`)) return;
    setSubmitting(true);
    setError('');
    try {
      await api.deleteAccrualPlan(plan.id);
      router.push('/leaves/accrual-plans');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6 max-w-4xl">
      <Card>
        <div className="space-y-4">
          <Input
            label={t('leaves.plansTitle')}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
          <Input
            label={t('settings.groupDescription')}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={t('leaves.accruedGainTime')}
              value={form.accrued_gain_time}
              onChange={(e) => setForm({ ...form, accrued_gain_time: e.target.value })}
              options={[
                { value: 'start_of_period', label: 'Start of period' },
                { value: 'end_of_period', label: 'End of period' },
              ]}
            />
            <Select
              label={t('leaves.carryOverTime')}
              value={form.carry_over_time}
              onChange={(e) => setForm({ ...form, carry_over_time: e.target.value })}
              options={[
                { value: 'start_of_year', label: 'Start of year' },
                { value: 'allocation_date', label: 'Allocation date' },
                { value: 'custom', label: 'Custom' },
              ]}
            />
            <Select
              label={t('leaves.seniorityFrom')}
              value={form.seniority_from}
              onChange={(e) => setForm({ ...form, seniority_from: e.target.value })}
              helperText={t('leaves.seniorityFromHint')}
              options={[
                { value: 'allocation_date', label: t('leaves.seniorityFromAllocation') },
                { value: 'hire_date', label: t('leaves.seniorityFromHire') },
              ]}
            />
          </div>
          {form.carry_over_time === 'custom' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                type="number"
                label={t('leaves.carryOverMonth')}
                value={String(form.carry_over_month ?? 1)}
                onChange={(e) =>
                  setForm({
                    ...form,
                    carry_over_month: Math.min(
                      12,
                      Math.max(1, Number(e.target.value) || 1),
                    ),
                  })
                }
              />
              <Input
                type="number"
                label={t('leaves.carryOverDay')}
                value={String(form.carry_over_day ?? 1)}
                onChange={(e) =>
                  setForm({
                    ...form,
                    carry_over_day: Math.min(
                      31,
                      Math.max(1, Number(e.target.value) || 1),
                    ),
                  })
                }
              />
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.based_on_worked_time}
              onChange={(e) => setForm({ ...form, based_on_worked_time: e.target.checked })}
            />
            {t('leaves.basedOnWorkedTime')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            />
            {t('leaves.isActive')}
          </label>
        </div>
      </Card>

      <Card>
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-sm">{t('leaves.milestones')}</h3>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                const nextSeq =
                  Math.max(0, ...form.milestones.map((m) => Number(m.sequence) || 0)) + 10;
                setForm({
                  ...form,
                  milestones: [...form.milestones, emptyMilestone(nextSeq)],
                });
              }}
            >
              {t('leaves.addMilestone')}
            </Button>
          </div>
          {form.milestones.map((ms, idx) => (
            <div
              key={idx}
              className="space-y-3 p-3 rounded-lg border border-card-border bg-background-secondary"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Name"
                  value={ms.name || ''}
                  onChange={(e) => updateMilestone(idx, { name: e.target.value })}
                />
                <Select
                  label={t('leaves.frequency')}
                  value={ms.frequency}
                  onChange={(e) => updateMilestone(idx, { frequency: e.target.value })}
                  options={[
                    { value: 'hourly', label: 'Hourly' },
                    { value: 'per_hour_worked', label: 'Per hour worked' },
                    { value: 'daily', label: 'Daily' },
                    { value: 'weekly', label: 'Weekly' },
                    { value: 'monthly', label: 'Monthly' },
                    { value: 'twice_month', label: 'Twice a month' },
                    { value: 'twice_year', label: 'Twice a year' },
                    { value: 'yearly', label: 'Yearly' },
                  ]}
                />
                <Input
                  type="number"
                  label={t('leaves.accrualAmount')}
                  value={String(ms.accrual_amount)}
                  onChange={(e) =>
                    updateMilestone(idx, { accrual_amount: Number(e.target.value) || 0 })
                  }
                />
                {ms.frequency === 'weekly' && (
                  <Select
                    label={t('leaves.frequencyDay')}
                    value={String(ms.frequency_day ?? 0)}
                    onChange={(e) =>
                      updateMilestone(idx, { frequency_day: Number(e.target.value) })
                    }
                    helperText={t('leaves.frequencyDayHintWeekly')}
                    options={[
                      { value: '0', label: 'Monday' },
                      { value: '1', label: 'Tuesday' },
                      { value: '2', label: 'Wednesday' },
                      { value: '3', label: 'Thursday' },
                      { value: '4', label: 'Friday' },
                      { value: '5', label: 'Saturday' },
                      { value: '6', label: 'Sunday' },
                    ]}
                  />
                )}
                {(ms.frequency === 'monthly' || ms.frequency === 'twice_month') && (
                  <Input
                    type="number"
                    label={
                      ms.frequency === 'twice_month'
                        ? t('leaves.frequencyDayFirst')
                        : t('leaves.frequencyDay')
                    }
                    value={String(ms.frequency_day ?? 1)}
                    onChange={(e) =>
                      updateMilestone(idx, {
                        frequency_day: Number(e.target.value) || 1,
                      })
                    }
                    helperText={
                      ms.frequency === 'twice_month'
                        ? t('leaves.frequencyDayHintTwiceMonth')
                        : t('leaves.frequencyDayHintMonthly')
                    }
                  />
                )}
                {ms.frequency === 'twice_month' && (
                  <Input
                    type="number"
                    label={t('leaves.frequencyDaySecond')}
                    value={String(ms.frequency_day_2 ?? 15)}
                    onChange={(e) =>
                      updateMilestone(idx, {
                        frequency_day_2: Number(e.target.value) || 15,
                      })
                    }
                    helperText={t('leaves.frequencyDayHintTwiceMonthSecond')}
                  />
                )}
                {(ms.frequency === 'yearly' || ms.frequency === 'twice_year') && (
                  <>
                    <Input
                      type="number"
                      label={t('leaves.frequencyMonth')}
                      value={String(ms.frequency_month ?? 1)}
                      onChange={(e) =>
                        updateMilestone(idx, {
                          frequency_month: Number(e.target.value) || 1,
                        })
                      }
                    />
                    <Input
                      type="number"
                      label={t('leaves.frequencyDay')}
                      value={String(ms.frequency_day ?? 1)}
                      onChange={(e) =>
                        updateMilestone(idx, {
                          frequency_day: Number(e.target.value) || 1,
                        })
                      }
                      helperText={t('leaves.frequencyDayHintYearly')}
                    />
                  </>
                )}
                {ms.frequency === 'twice_year' && (
                  <>
                    <Input
                      type="number"
                      label={t('leaves.frequencyMonthSecond')}
                      value={String(ms.frequency_month_2 ?? 7)}
                      onChange={(e) =>
                        updateMilestone(idx, {
                          frequency_month_2: Number(e.target.value) || 7,
                        })
                      }
                    />
                    <Input
                      type="number"
                      label={t('leaves.frequencyDaySecond')}
                      value={String(ms.frequency_day_2 ?? 1)}
                      onChange={(e) =>
                        updateMilestone(idx, {
                          frequency_day_2: Number(e.target.value) || 1,
                        })
                      }
                    />
                  </>
                )}
                <Select
                  label={t('leaves.carryOverPolicy')}
                  value={ms.carry_over_policy || 'limited'}
                  onChange={(e) => updateMilestone(idx, { carry_over_policy: e.target.value })}
                  options={[
                    { value: 'lost', label: 'Lost' },
                    { value: 'unlimited', label: 'Unlimited' },
                    { value: 'limited', label: 'Limited' },
                  ]}
                />
                {(ms.carry_over_policy === 'limited' || !ms.carry_over_policy) && (
                  <Input
                    type="number"
                    label={t('leaves.carryOverLimit')}
                    value={String(ms.carry_over_limit ?? '')}
                    onChange={(e) =>
                      updateMilestone(idx, {
                        carry_over_limit:
                          e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                  />
                )}
                <Input
                  type="number"
                  label={t('leaves.carryOverValidityValue')}
                  value={String(ms.carry_over_validity_value ?? '')}
                  onChange={(e) =>
                    updateMilestone(idx, {
                      carry_over_validity_value:
                        e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                />
                <Select
                  label={t('leaves.carryOverValidityUnit')}
                  value={ms.carry_over_validity_unit || 'months'}
                  onChange={(e) =>
                    updateMilestone(idx, { carry_over_validity_unit: e.target.value })
                  }
                  options={[
                    { value: 'days', label: 'Days' },
                    { value: 'months', label: 'Months' },
                  ]}
                />
                <Input
                  type="number"
                  label={t('leaves.yearlyCap')}
                  value={String(ms.yearly_cap ?? '')}
                  onChange={(e) =>
                    updateMilestone(idx, {
                      yearly_cap: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                />
                <Input
                  type="number"
                  label={t('leaves.balanceCap')}
                  value={String(ms.balance_cap ?? '')}
                  onChange={(e) =>
                    updateMilestone(idx, {
                      balance_cap: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                />
                <Select
                  label={t('leaves.milestoneStart')}
                  value={ms.milestone_start || 'immediate'}
                  onChange={(e) => updateMilestone(idx, { milestone_start: e.target.value })}
                  options={[
                    { value: 'immediate', label: 'At allocation creation' },
                    { value: 'after_period', label: 'After a period' },
                  ]}
                />
                {ms.milestone_start === 'after_period' && (
                  <>
                    <Input
                      type="number"
                      label={t('leaves.afterValue')}
                      value={String(ms.after_value ?? 0)}
                      onChange={(e) =>
                        updateMilestone(idx, {
                          after_value: Number(e.target.value) || 0,
                        })
                      }
                      helperText={t('leaves.afterValueHint')}
                    />
                    <Select
                      label={t('leaves.afterUnit')}
                      value={ms.after_unit || 'years'}
                      onChange={(e) =>
                        updateMilestone(idx, { after_unit: e.target.value })
                      }
                      options={[
                        { value: 'days', label: 'Days' },
                        { value: 'months', label: 'Months' },
                        { value: 'years', label: 'Years' },
                      ]}
                    />
                  </>
                )}
                <Input
                  type="number"
                  label={t('leaves.sequence')}
                  value={String(ms.sequence ?? (idx + 1) * 10)}
                  onChange={(e) =>
                    updateMilestone(idx, {
                      sequence: Number(e.target.value) || (idx + 1) * 10,
                    })
                  }
                  helperText={t('leaves.sequenceHint')}
                />
              </div>
              {form.milestones.length > 1 && (
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  onClick={() =>
                    setForm({
                      ...form,
                      milestones: form.milestones.filter((_, i) => i !== idx),
                    })
                  }
                >
                  {t('common.delete')}
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>

      {error && <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>}

      <div className="flex justify-between gap-2 flex-wrap">
        <div>
          {mode === 'edit' && (
            <Button type="button" variant="danger" onClick={del} disabled={submitting}>
              {t('common.delete')}
            </Button>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => router.push('/leaves/accrual-plans')}
          >
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={submitting} disabled={!form.name.trim()}>
            {t('common.save')}
          </Button>
        </div>
      </div>
    </form>
  );
}
