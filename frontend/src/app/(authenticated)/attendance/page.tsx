'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { applyListControls, uniqueOptions, useListControls } from '@/lib/listControls';
import { api, AttendanceRecord, ServerNotRespondingError } from '@/lib/api';
import { Badge, Button, ControlPanel, ListView } from '@/components/ui';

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
  const { search, setSearch, filters, setFilter, groupBy, setGroupBy } = useListControls();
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

  const filtered = useMemo(
    () =>
      applyListControls(records, {
        search,
        getSearchText: (r) => `${r.date} ${r.status} ${r.source}`,
        filters,
        getFilterValue: (r, key) => (key === 'status' ? r.status : ''),
      }),
    [filters, records, search],
  );

  return (
    <div className="space-y-6">
      <ControlPanel
        title={t('attendance.myAttendance')}
        canCreate={false}
        extraActions={
          <>
            {canCheckIn && (
              <Button size="sm" onClick={doCheckIn} loading={acting}>
                {t('attendance.checkIn')}
              </Button>
            )}
            {canCheckOut && (
              <Button size="sm" onClick={doCheckOut} loading={acting} variant="secondary">
                {t('attendance.checkOut')}
              </Button>
            )}
          </>
        }
        search={search}
        onSearchChange={setSearch}
        filters={[
          {
            key: 'status',
            label: t('attendance.status'),
            options: uniqueOptions(records, (r) => r.status, (v) =>
              t(`attendance.${v}` as never),
            ),
          },
        ]}
        activeFilters={filters}
        onFilterChange={setFilter}
        groupByOptions={[
          { value: 'status', label: t('attendance.status') },
          { value: 'source', label: t('attendance.source') },
        ]}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
      />

      {message && (
        <div className="p-3 rounded-lg bg-success/10 text-success text-sm">{message}</div>
      )}

      <ListView
        records={filtered}
        loading={loading}
        emptyMessage={t('attendance.empty')}
        getRowId={(r) => r.id}
        groupBy={groupBy}
        getGroupValue={(r, key) => (key === 'source' ? r.source : r.status)}
        getGroupLabel={(value, key) =>
          key === 'status' ? t(`attendance.${value}` as never) : value
        }
        columns={[
          { key: 'date', header: t('attendance.date'), className: 'font-medium' },
          {
            key: 'check_in',
            header: t('attendance.checkIn'),
            render: (r) => formatTime(r.check_in),
          },
          {
            key: 'check_out',
            header: t('attendance.checkOut'),
            render: (r) => formatTime(r.check_out),
          },
          {
            key: 'hours',
            header: t('attendance.hours'),
            render: (r) => hoursBetween(r.check_in, r.check_out),
          },
          {
            key: 'status',
            header: t('attendance.status'),
            render: (r) => (
              <Badge variant="success" size="sm">
                {t(`attendance.${r.status}` as never)}
              </Badge>
            ),
          },
          {
            key: 'source',
            header: t('attendance.source'),
            className: 'text-foreground-muted text-xs',
          },
        ]}
      />
    </div>
  );
}
