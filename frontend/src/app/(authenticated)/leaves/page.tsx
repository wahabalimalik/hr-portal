'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, LeaveRequest, ServerNotRespondingError } from '@/lib/api';
import { Badge, Button, Card, LoadingSpinner } from '@/components/ui';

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
  const [balances, setBalances] = useState<
    {
      leave_type_id: string;
      leave_type_name: string;
      entitled: number;
      taken: number;
      remaining: number;
    }[]
  >([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [reqs, bal] = await Promise.all([
        api.listLeaveRequests({ limit: 100 }),
        api.myLeaveBalances().catch(() => ({ balances: [] })),
      ]);
      setRequests(reqs.leave_requests);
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

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-foreground">
          {isAdmin ? t('leaves.allLeaves') : t('leaves.myLeaves')}
        </h1>
        <Link href="/leaves/new">
          <Button>{t('leaves.requestLeave')}</Button>
        </Link>
      </div>

      {!isAdmin && balances.length > 0 && (
        <Card>
          <h3 className="text-lg font-semibold text-foreground mb-4">
            {t('leaves.balances')}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {balances.map((b) => (
              <div
                key={b.leave_type_id}
                className="p-3 rounded-lg bg-background-secondary border border-card-border"
              >
                <div className="text-sm font-medium text-foreground">
                  {b.leave_type_name}
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-foreground-muted">
                  <span>
                    {t('leaves.entitled')}: {b.entitled}
                  </span>
                  <span>
                    {t('leaves.taken')}: {b.taken}
                  </span>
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
                  {isAdmin && (
                    <th className="p-3 text-start">{t('employees.fullName')}</th>
                  )}
                  <th className="p-3 text-start">{t('leaves.leaveType')}</th>
                  <th className="p-3 text-start">{t('leaves.fromDate')}</th>
                  <th className="p-3 text-start">{t('leaves.toDate')}</th>
                  <th className="p-3 text-start">{t('leaves.days')}</th>
                  <th className="p-3 text-start">{t('leaves.status')}</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => router.push(`/leaves/${r.id}`)}
                    className="border-b border-card-border last:border-b-0 cursor-pointer hover:bg-background-secondary transition-colors"
                  >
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
