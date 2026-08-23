'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, LeaveRequest, ServerNotRespondingError } from '@/lib/api';
import {
  Badge,
  Breadcrumb,
  Button,
  Card,
  FormActionPanel,
  LoadingSpinner,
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

export default function LeaveDetailPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [request, setRequest] = useState<LeaveRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [decisionNote, setDecisionNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await api.getLeaveRequest(params.id);
      setRequest(res.leave_request);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) {
        router.push('/server-error');
        return;
      }
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [params?.id, router]);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (action: 'approve' | 'reject') => {
    if (!request) return;
    setBusy(true);
    setError('');
    try {
      if (action === 'approve') {
        await api.approveLeave(request.id, decisionNote || undefined);
      } else {
        await api.rejectLeave(request.id, decisionNote || undefined);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner />;
  if (notFound || !request) {
    return (
      <Card>
        <p className="text-foreground-muted">Not found.</p>
        <div className="mt-4">
          <Link href="/leaves">
            <Button variant="secondary">{t('common.back')}</Button>
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Breadcrumb
        items={[
          { label: t('nav.leaves'), href: '/leaves' },
          { label: `${request.leave_type_name} (${request.days})` },
        ]}
      />
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-2xl font-bold text-foreground">
            {request.employee_name}
          </h1>
          <Badge variant={statusVariant[request.status] || 'default'}>
            {t(`leaves.${request.status}` as never)}
          </Badge>
          {request.approval_stage && request.status === 'pending' && (
            <Badge variant="info" size="sm">
              {request.approval_stage === 'officer_pending'
                ? t('leaves.stageOfficerPending')
                : t('leaves.stageApproverPending')}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <FormActionPanel />
          <Link href="/leaves">
            <Button variant="secondary">{t('common.back')}</Button>
          </Link>
        </div>
      </div>

      <Card>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
          <Field label={t('leaves.leaveType')} value={request.leave_type_name} />
          <Field label={t('leaves.days')} value={String(request.days)} />
          <Field
            label={t('leaves.durationType')}
            value={request.duration_type || 'day'}
          />
          <Field label={t('leaves.fromDate')} value={request.from_date} />
          <Field label={t('leaves.toDate')} value={request.to_date} />
          {request.duration_type === 'half_day' && (
            <Field
              label={t('leaves.halfDayPeriod')}
              value={
                request.half_day_period === 'pm'
                  ? t('leaves.halfDayPm')
                  : t('leaves.halfDayAm')
              }
            />
          )}
          {request.duration_type === 'hours' && (
            <>
              <Field label={t('leaves.startTime')} value={request.start_time || '-'} />
              <Field label={t('leaves.endTime')} value={request.end_time || '-'} />
            </>
          )}
          <Field
            label={t('leaves.submittedAt')}
            value={request.submitted_at?.slice(0, 19).replace('T', ' ') || '-'}
          />
          <Field
            label={t('leaves.approverNote')}
            value={request.approver_note || '-'}
          />
          <div className="sm:col-span-2">
            <div className="text-xs uppercase tracking-wider text-foreground-muted mb-1">
              {t('leaves.reason')}
            </div>
            <div className="text-sm text-foreground whitespace-pre-line">
              {request.reason || '-'}
            </div>
          </div>
          <div className="sm:col-span-2">
            <div className="text-xs uppercase tracking-wider text-foreground-muted mb-1">
              {t('leaves.supportingDocument')}
            </div>
            {request.document ? (
              <div className="text-sm text-foreground space-y-1">
                <div className="font-medium">{request.document.title}</div>
                {request.document.filename && (
                  <div className="text-foreground-muted font-mono text-xs">
                    {request.document.filename}
                  </div>
                )}
                {request.document.storage_path && request.document_id && (
                  <a
                    href={api.documentFileUrl(request.document_id)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-primary hover:underline text-sm mt-1"
                  >
                    {t('leaves.viewDocument')}
                  </a>
                )}
              </div>
            ) : (
              <div className="text-sm text-foreground">-</div>
            )}
          </div>
        </div>
      </Card>

      {request.can_approve && request.status === 'pending' && (
        <Card>
          <h3 className="text-lg font-semibold text-foreground mb-3">
            {t('common.actions')}
          </h3>
          <div className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">
                {t('leaves.approverNote')}
              </label>
              <textarea
                className="w-full px-4 py-2.5 rounded-lg bg-input-bg text-foreground border border-input-border focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                rows={2}
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
              />
            </div>
            {error && (
              <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm break-words">
                {error}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => decide('reject')}
                disabled={busy}
              >
                {t('common.reject')}
              </Button>
              <Button onClick={() => decide('approve')} loading={busy}>
                {t('common.approve')}
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wider text-foreground-muted mb-1">
        {label}
      </div>
      <div className="text-sm text-foreground">{value}</div>
    </div>
  );
}
