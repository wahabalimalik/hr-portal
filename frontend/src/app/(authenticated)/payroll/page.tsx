'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, Payslip, ServerNotRespondingError } from '@/lib/api';
import { Badge, Button, Card, LoadingSpinner } from '@/components/ui';

const statusVariant: Record<string, 'success' | 'warning' | 'danger' | 'default' | 'info'> = {
  paid: 'success',
  issued: 'info',
  draft: 'warning',
};

export default function PayrollPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';

  const [payslips, setPayslips] = useState<Payslip[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = isAdmin
        ? await api.listPayslips({ limit: 200 })
        : await api.myPayslips(50);
      setPayslips(res.payslips);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, router]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-foreground">
        {isAdmin ? t('payroll.allPayslips') : t('payroll.myPayslips')}
      </h1>

      {loading ? (
        <LoadingSpinner />
      ) : payslips.length === 0 ? (
        <Card>
          <p className="text-foreground-muted">{t('payroll.empty')}</p>
        </Card>
      ) : (
        <Card padding="none">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-card-border text-foreground-muted">
                  {isAdmin && <th className="p-3 text-start">{t('employees.fullName')}</th>}
                  <th className="p-3 text-start">{t('payroll.periodStart')}</th>
                  <th className="p-3 text-start">{t('payroll.periodEnd')}</th>
                  <th className="p-3 text-end">{t('payroll.gross')}</th>
                  <th className="p-3 text-end">{t('payroll.deductions')}</th>
                  <th className="p-3 text-end">{t('payroll.net')}</th>
                  <th className="p-3 text-start">{t('payroll.currency')}</th>
                  <th className="p-3 text-start">{t('payroll.status')}</th>
                  <th className="p-3 text-start">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {payslips.map((p) => (
                  <tr key={p.id} className="border-b border-card-border last:border-b-0">
                    {isAdmin && <td className="p-3 font-medium">{p.employee_name}</td>}
                    <td className="p-3">{p.period_start}</td>
                    <td className="p-3">{p.period_end}</td>
                    <td className="p-3 text-end font-mono">{p.gross.toFixed(2)}</td>
                    <td className="p-3 text-end font-mono">{p.deductions.toFixed(2)}</td>
                    <td className="p-3 text-end font-mono font-semibold">{p.net.toFixed(2)}</td>
                    <td className="p-3">{p.currency}</td>
                    <td className="p-3">
                      <Badge variant={statusVariant[p.status] || 'default'} size="sm">
                        {t(`payroll.${p.status}` as never)}
                      </Badge>
                    </td>
                    <td className="p-3">
                      {p.pdf_url && (
                        <a
                          href={p.pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Button size="sm" variant="secondary">
                            {t('payroll.downloadPdf')}
                          </Button>
                        </a>
                      )}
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
