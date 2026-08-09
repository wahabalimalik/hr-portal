'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { LeaveType, ServerNotRespondingError, api } from '@/lib/api';
import { Badge, Button, Card, Input, LoadingSpinner, Modal, Select } from '@/components/ui';

const emptyType = {
  name_en: '',
  name_ar: '',
  default_days_per_year: 0,
  is_paid: true,
  color: '#3b82f6',
  duration_type: 'day',
  count_as: 'absence',
  requires_allocation: true,
  allow_employee_allocation_request: false,
  request_approval: 'officer',
  allocation_approval: 'officer',
  allow_negative: false,
  negative_cap: 0,
  require_supporting_document: false,
  ignore_public_holidays: false,
  hide_on_dashboard: false,
  eligible_for_accrual_rate: true,
  is_active: true,
};

const APPROVAL_OPTIONS = [
  { value: 'none', label: 'None Needed' },
  { value: 'officer', label: 'By Time Off Officer' },
  { value: 'employee_approver', label: "By Employee's Approver" },
  { value: 'both', label: 'Approver + Officer' },
];

export default function TimeOffTypesPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LeaveType | null>(null);
  const [form, setForm] = useState(emptyType);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listLeaveTypes();
      setTypes(res.leave_types);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyType);
    setError('');
    setModalOpen(true);
  };

  const openEdit = (lt: LeaveType) => {
    setEditing(lt);
    setForm({
      name_en: lt.name_en,
      name_ar: lt.name_ar || '',
      default_days_per_year: lt.default_days_per_year,
      is_paid: lt.is_paid ?? true,
      color: lt.color || '#3b82f6',
      duration_type: lt.duration_type || 'day',
      count_as: lt.count_as || 'absence',
      requires_allocation: lt.requires_allocation ?? true,
      allow_employee_allocation_request: lt.allow_employee_allocation_request ?? false,
      request_approval: lt.request_approval || 'officer',
      allocation_approval: lt.allocation_approval || 'officer',
      allow_negative: lt.allow_negative ?? false,
      negative_cap: lt.negative_cap || 0,
      require_supporting_document: lt.require_supporting_document ?? false,
      ignore_public_holidays: lt.ignore_public_holidays ?? false,
      hide_on_dashboard: lt.hide_on_dashboard ?? false,
      eligible_for_accrual_rate: lt.eligible_for_accrual_rate ?? true,
      is_active: lt.is_active ?? true,
    });
    setError('');
    setModalOpen(true);
  };

  const save = async () => {
    if (!form.name_en.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      if (editing) await api.updateLeaveType(editing.id, form);
      else await api.createLeaveType(form);
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t('leaves.typesTitle')}</h1>
          <p className="text-sm text-foreground-muted mt-1 max-w-2xl">{t('leaves.typesDesc')}</p>
        </div>
        <Button onClick={openCreate}>{t('leaves.addType')}</Button>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : types.length === 0 ? (
        <Card>
          <p className="text-foreground-muted">{t('leaves.emptyTypes')}</p>
        </Card>
      ) : (
        <Card padding="none">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-card-border text-foreground-muted">
                  <th className="p-3 text-start">{t('leaves.leaveType')}</th>
                  <th className="p-3 text-start">{t('leaves.requiresAllocation')}</th>
                  <th className="p-3 text-start">{t('leaves.requestApproval')}</th>
                  <th className="p-3 text-start">{t('common.status')}</th>
                  <th className="p-3 text-start">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {types.map((lt) => (
                  <tr key={lt.id} className="border-b border-card-border last:border-b-0">
                    <td className="p-3">
                      <span
                        className="inline-block w-2.5 h-2.5 rounded-full me-2"
                        style={{ backgroundColor: lt.color }}
                      />
                      {lt.name_en}
                    </td>
                    <td className="p-3">
                      {lt.requires_allocation ? t('common.yes') : t('common.no')}
                    </td>
                    <td className="p-3 font-mono text-xs">{lt.request_approval}</td>
                    <td className="p-3">
                      <Badge variant={lt.is_active ? 'success' : 'danger'} size="sm">
                        {lt.is_active ? t('leaves.isActive') : t('settings.inactive')}
                      </Badge>
                    </td>
                    <td className="p-3">
                      <Button size="sm" variant="secondary" onClick={() => openEdit(lt)}>
                        {t('common.edit')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t('leaves.editType') : t('leaves.addType')}
        size="lg"
      >
        <div className="space-y-4 max-h-[70vh] overflow-y-auto pe-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Name (EN)"
              value={form.name_en}
              onChange={(e) => setForm({ ...form, name_en: e.target.value })}
              required
            />
            <Input
              label="Name (AR)"
              value={form.name_ar}
              onChange={(e) => setForm({ ...form, name_ar: e.target.value })}
            />
            <Input
              type="number"
              label={t('leaves.entitled')}
              value={String(form.default_days_per_year)}
              onChange={(e) =>
                setForm({ ...form, default_days_per_year: Number(e.target.value) || 0 })
              }
            />
            <Input
              label="Color"
              value={form.color}
              onChange={(e) => setForm({ ...form, color: e.target.value })}
            />
            <Select
              label={t('leaves.durationType')}
              value={form.duration_type}
              onChange={(e) => setForm({ ...form, duration_type: e.target.value })}
              options={[
                { value: 'day', label: 'Day' },
                { value: 'half_day', label: 'Half Day' },
                { value: 'hours', label: 'Hours' },
              ]}
            />
            <Select
              label={t('leaves.countAs')}
              value={form.count_as}
              onChange={(e) => setForm({ ...form, count_as: e.target.value })}
              options={[
                { value: 'absence', label: 'Absence' },
                { value: 'worked_time', label: 'Worked Time' },
              ]}
            />
            <Select
              label={t('leaves.requestApproval')}
              value={form.request_approval}
              onChange={(e) => setForm({ ...form, request_approval: e.target.value })}
              options={APPROVAL_OPTIONS}
            />
            <Select
              label={t('leaves.allocationApproval')}
              value={form.allocation_approval}
              onChange={(e) => setForm({ ...form, allocation_approval: e.target.value })}
              options={APPROVAL_OPTIONS}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.is_paid}
              onChange={(e) => setForm({ ...form, is_paid: e.target.checked })}
            />
            {t('leaves.isPaid')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.requires_allocation}
              onChange={(e) => setForm({ ...form, requires_allocation: e.target.checked })}
            />
            {t('leaves.requiresAllocation')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.allow_employee_allocation_request}
              onChange={(e) =>
                setForm({ ...form, allow_employee_allocation_request: e.target.checked })
              }
            />
            {t('leaves.allowEmployeeAllocationRequest')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.allow_negative}
              onChange={(e) => setForm({ ...form, allow_negative: e.target.checked })}
            />
            {t('leaves.allowNegative')}
          </label>
          {form.allow_negative && (
            <Input
              type="number"
              label={t('leaves.negativeCap')}
              value={String(form.negative_cap)}
              onChange={(e) => setForm({ ...form, negative_cap: Number(e.target.value) || 0 })}
            />
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.require_supporting_document}
              onChange={(e) =>
                setForm({ ...form, require_supporting_document: e.target.checked })
              }
            />
            {t('leaves.requireSupportingDocument')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.ignore_public_holidays}
              onChange={(e) =>
                setForm({ ...form, ignore_public_holidays: e.target.checked })
              }
            />
            {t('leaves.ignorePublicHolidays')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.hide_on_dashboard}
              onChange={(e) => setForm({ ...form, hide_on_dashboard: e.target.checked })}
            />
            {t('leaves.hideOnDashboard')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.eligible_for_accrual_rate}
              onChange={(e) =>
                setForm({ ...form, eligible_for_accrual_rate: e.target.checked })
              }
            />
            {t('leaves.eligibleForAccrualRate')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            />
            {t('leaves.isActive')}
          </label>
          {error && (
            <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={save} loading={submitting} disabled={!form.name_en.trim()}>
              {t('common.save')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
