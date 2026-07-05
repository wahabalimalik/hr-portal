'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import {
  api,
  DashboardResponse,
  DashboardStatsAdmin,
  DashboardStatsEmployee,
  ServerNotRespondingError,
} from '@/lib/api';
import { Card, LoadingSpinner, Button, Badge } from '@/components/ui';

function isAdminStats(stats: DashboardStatsAdmin | DashboardStatsEmployee): stats is DashboardStatsAdmin {
  return (stats as DashboardStatsAdmin).total_employees !== undefined;
}

export default function DashboardPage() {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);

  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingIn, setCheckingIn] = useState(false);

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await api.getDashboard();
      setData(res);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const handleCheckIn = async () => {
    setCheckingIn(true);
    try {
      await api.checkIn();
      await fetchDashboard();
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setCheckingIn(false);
    }
  };

  const handleCheckOut = async () => {
    setCheckingIn(true);
    try {
      await api.checkOut();
      await fetchDashboard();
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setCheckingIn(false);
    }
  };

  if (loading || !data) return <LoadingSpinner />;

  const isAdmin = data.role !== 'employee';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t('dashboard.title')}</h1>
          <p className="text-foreground-muted mt-1">
            {t('dashboard.welcome')}, {user?.name || ''}
          </p>
        </div>
        <div className="text-sm text-foreground-muted">{data.today}</div>
      </div>

      {isAdmin && isAdminStats(data.stats) ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <StatCard label={t('dashboard.totalEmployees')} value={data.stats.total_employees} />
          <StatCard label={t('dashboard.activeEmployees')} value={data.stats.active_employees} color="success" />
          <StatCard label={t('dashboard.presentToday')} value={data.stats.present_today} color="info" />
          <StatCard label={t('dashboard.onLeaveToday')} value={data.stats.on_leave_today} color="warning" />
          <StatCard label={t('dashboard.pendingLeaves')} value={data.stats.pending_leaves} color="danger" />
        </div>
      ) : !isAdmin && !isAdminStats(data.stats) ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label={t('dashboard.myPendingLeaves')}
              value={data.stats.pending_leaves}
              color="warning"
            />
            <StatCard
              label={t('dashboard.myApprovedLeaves')}
              value={data.stats.approved_leaves_this_year}
              color="success"
            />
            <StatCard
              label={t('dashboard.daysTakenThisYear')}
              value={data.stats.days_taken_this_year}
              color="info"
            />
            <Card>
              <div className="text-sm text-foreground-muted mb-2">
                {data.stats.checked_in_today
                  ? t('dashboard.checkedIn')
                  : t('dashboard.notCheckedIn')}
              </div>
              {!data.stats.checked_in_today ? (
                <Button onClick={handleCheckIn} loading={checkingIn} fullWidth>
                  {t('dashboard.checkIn')}
                </Button>
              ) : !data.stats.checked_out_today ? (
                <Button
                  onClick={handleCheckOut}
                  loading={checkingIn}
                  fullWidth
                  variant="secondary"
                >
                  {t('dashboard.checkOut')}
                </Button>
              ) : (
                <Badge variant="success">{t('attendance.present')}</Badge>
              )}
            </Card>
          </div>

          <Card>
            <h3 className="text-lg font-semibold text-foreground mb-3">
              {t('dashboard.quickActions')}
            </h3>
            <div className="flex flex-wrap gap-3">
              <Link href="/leaves">
                <Button variant="secondary">{t('dashboard.requestLeave')}</Button>
              </Link>
              <Link href="/attendance">
                <Button variant="secondary">{t('nav.attendance')}</Button>
              </Link>
              <Link href="/profile">
                <Button variant="secondary">{t('dashboard.viewProfile')}</Button>
              </Link>
            </div>
          </Card>
        </>
      ) : null}

      <Card>
        <h3 className="text-lg font-semibold text-foreground mb-4">
          {t('dashboard.recentAnnouncements')}
        </h3>
        {data.recent_announcements.length === 0 ? (
          <p className="text-foreground-muted text-sm">{t('dashboard.noAnnouncements')}</p>
        ) : (
          <ul className="space-y-3">
            {data.recent_announcements.map((a) => {
              const title = locale === 'ar' && a.title_ar ? a.title_ar : a.title_en;
              const body = locale === 'ar' && a.body_ar ? a.body_ar : a.body_en;
              return (
                <li
                  key={a.id}
                  className="p-4 rounded-lg bg-background-secondary border border-card-border"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="font-semibold text-foreground truncate">{title}</h4>
                      <p className="text-sm text-foreground-muted mt-1 line-clamp-2">{body}</p>
                    </div>
                    <div className="text-xs text-foreground-muted whitespace-nowrap">
                      {a.published_at?.slice(0, 10)}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

function StatCard({
  label,
  value,
  color = 'default',
}: {
  label: string;
  value: number | string;
  color?: 'default' | 'success' | 'warning' | 'danger' | 'info';
}) {
  const colorClasses: Record<string, string> = {
    default: 'text-foreground',
    success: 'text-success',
    warning: 'text-warning',
    danger: 'text-danger',
    info: 'text-primary',
  };
  return (
    <Card>
      <div className="text-sm text-foreground-muted mb-1">{label}</div>
      <div className={`text-3xl font-bold ${colorClasses[color]}`}>{value}</div>
    </Card>
  );
}
