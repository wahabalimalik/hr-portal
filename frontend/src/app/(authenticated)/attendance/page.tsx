'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, AttendanceRecord, ServerNotRespondingError } from '@/lib/api';
import { Badge, Button, Card, LoadingSpinner } from '@/components/ui';

function formatTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

function hoursBetween(start?: string | null, end?: string | null): string {
  if (!start || !end) return '-';
  try {
    const s = new Date(start).getTime();
    const e = new Date(end).getTime();
    const diff = (e - s) / (1000 * 60 * 60);
    return diff > 0 ? diff.toFixed(2) : '-';
  } catch {
    return '-';
  }
}

export default function AttendancePage() {
  const { t } = useTranslation();
  const router = useRouter();
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.myAttendance({ limit: 60 });
      setRecords(res.records);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  const today = new Date().toISOString().slice(0, 10);
  const todayRecord = records.find((r) => r.date === today);
  const canCheckIn = !todayRecord?.check_in;
  const canCheckOut = todayRecord?.check_in && !todayRecord?.check_out;

  const doCheckIn = async () => {
    setActing(true);
    setMessage('');
    try {
      await api.checkIn();
      setMessage(t('attendance.checkInSuccess'));
      await load();
    } finally {
      setActing(false);
    }
  };

  const doCheckOut = async () => {
    setActing(true);
    setMessage('');
    try {
      await api.checkOut();
      setMessage(t('attendance.checkOutSuccess'));
      await load();
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-foreground">{t('attendance.myAttendance')}</h1>
        <div className="flex gap-2">
          {canCheckIn && (
            <Button onClick={doCheckIn} loading={acting}>
              {t('attendance.checkIn')}
            </Button>
          )}
          {canCheckOut && (
            <Button onClick={doCheckOut} loading={acting} variant="secondary">
              {t('attendance.checkOut')}
            </Button>
          )}
        </div>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-success/10 text-success text-sm">{message}</div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : records.length === 0 ? (
        <Card>
          <p className="text-foreground-muted">{t('attendance.empty')}</p>
        </Card>
      ) : (
        <Card padding="none">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-card-border text-foreground-muted">
                  <th className="p-3 text-start">{t('attendance.date')}</th>
                  <th className="p-3 text-start">{t('attendance.checkIn')}</th>
                  <th className="p-3 text-start">{t('attendance.checkOut')}</th>
                  <th className="p-3 text-start">{t('attendance.hours')}</th>
                  <th className="p-3 text-start">{t('attendance.status')}</th>
                  <th className="p-3 text-start">{t('attendance.source')}</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id} className="border-b border-card-border last:border-b-0">
                    <td className="p-3 font-medium">{r.date}</td>
                    <td className="p-3">{formatTime(r.check_in)}</td>
                    <td className="p-3">{formatTime(r.check_out)}</td>
                    <td className="p-3">{hoursBetween(r.check_in, r.check_out)}</td>
                    <td className="p-3">
                      <Badge variant="success" size="sm">
                        {t(`attendance.${r.status}` as never)}
                      </Badge>
                    </td>
                    <td className="p-3 text-foreground-muted text-xs">{r.source}</td>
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
