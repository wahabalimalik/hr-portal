'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import {
  api,
  LeaveRequest,
  LeaveType,
  ServerNotRespondingError,
} from '@/lib/api';
import {
  Badge,
  Button,
  Card,
  Input,
  LoadingSpinner,
  Modal,
  Select,
} from '@/components/ui';

const statusVariant: Record<
  string,
  'success' | 'warning' | 'danger' | 'default' | 'info'
> = {
  approved: 'success',
  pending: 'warning',
  rejected: 'danger',
  cancelled: 'default',
};

export default function LeavesPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';

  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [balances, setBalances] = useState<
    { leave_type_id: string; leave_type_name: string; entitled: number; taken: number; remaining: number }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ leave_type_id: '', from_date: '', to_date: '', reason: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [reqs, tps, bal] = await Promise.all([
        api.listLeaveRequests({ limit: 100 }),
        api.listLeaveTypes(),
        api.myLeaveBalances().catch(() => ({ balances: [] })),
      ]);
      setRequests(reqs.leave_requests);
      setTypes(tps.leave_types);
      setBalances(bal.balances);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await api.createLeaveRequest(form);
      setModalOpen(false);
      setForm({ leave_type_id: '', from_date: '', to_date: '', reason: '' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const decide = async (id: string, action: 'approve' | 'reject') => {
    try {
      if (action === 'approve') {
        await api.approveLeave(id);
      } else {
        await api.rejectLeave(id);
      }
      await load();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-foreground">
          {isAdmin ? t('leaves.allLeaves') : t('leaves.myLeaves')}
        </h1>
        <Button onClick={() => setModalOpen(true)}>{t('leaves.requestLeave')}</Button>
      </div>

      {!isAdmin && balances.length > 0 && (
        <Card>
          <h3 className="text-lg font-semibold text-foreground mb-4">{t('leaves.balances')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {balances.map((b) => (
              <div
                key={b.leave_type_id}
                className="p-3 rounded-lg bg-background-secondary border border-card-border"
              >
                <div className="text-sm font-medium text-foreground">{b.leave_type_name}</div>
                <div className="mt-2 flex items-center justify-between text-xs text-foreground-muted">
                  <span>{t('leaves.entitled')}: {b.entitled}</span>
                  <span>{t('leaves.taken')}: {b.taken}</span>
                  <span className="text-primary font-semibold">
                    {t('leaves.remaining')}: {b.remaining}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : requests.length === 0 ? (
        <Card>
          <p className="text-foreground-muted">{t('leaves.empty')}</p>
        </Card>
      ) : (
        <Card padding="none">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-card-border text-foreground-muted">
                  {isAdmin && <th className="p-3 text-start">{t('employees.fullName')}</th>}
                  <th className="p-3 text-start">{t('leaves.leaveType')}</th>
                  <th className="p-3 text-start">{t('leaves.fromDate')}</th>
                  <th className="p-3 text-start">{t('leaves.toDate')}</th>
                  <th className="p-3 text-start">{t('leaves.days')}</th>
                  <th className="p-3 text-start">{t('leaves.status')}</th>
                  {isAdmin && <th className="p-3 text-start">{t('common.actions')}</th>}
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id} className="border-b border-card-border last:border-b-0">
                    {isAdmin && <td className="p-3 font-medium">{r.employee_name}</td>}
                    <td className="p-3">{r.leave_type_name}</td>
                    <td className="p-3">{r.from_date}</td>
                    <td className="p-3">{r.to_date}</td>
                    <td className="p-3 font-mono">{r.days}</td>
                    <td className="p-3">
                      <Badge variant={statusVariant[r.status] || 'default'} size="sm">
                        {t(`leaves.${r.status}` as never)}
                      </Badge>
                    </td>
                    {isAdmin && (
                      <td className="p-3">
                        {r.status === 'pending' && (
                          <div className="flex gap-2">
                            <Button size="sm" onClick={() => decide(r.id, 'approve')}>
                              {t('common.approve')}
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => decide(r.id, 'reject')}>
                              {t('common.reject')}
                            </Button>
                          </div>
                        )}
                      </td>
                    )}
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
        title={t('leaves.newRequest')}
      >
        <form onSubmit={submit} className="space-y-4">
          <Select
            label={t('leaves.leaveType')}
            value={form.leave_type_id}
            onChange={(e) => setForm({ ...form, leave_type_id: e.target.value })}
            options={[
              { value: '', label: '-' },
              ...types.map((tp) => ({ value: tp.id, label: tp.name_en })),
            ]}
            required
          />
          <Input
            type="date"
            label={t('leaves.fromDate')}
            value={form.from_date}
            onChange={(e) => setForm({ ...form, from_date: e.target.value })}
            required
          />
          <Input
            type="date"
            label={t('leaves.toDate')}
            value={form.to_date}
            onChange={(e) => setForm({ ...form, to_date: e.target.value })}
            required
          />
          <Input
            label={t('leaves.reason')}
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
          />
          {error && <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={submitting}>
              {t('common.submit')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
