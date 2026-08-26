'use client';

import { ReactNode } from 'react';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { Button } from './Button';
import { Card } from './Card';
import { LoadingSpinner } from './LoadingSpinner';

export type ListColumn<T> = {
  key: string;
  header: string;
  className?: string;
  render?: (record: T) => ReactNode;
};

export function ListView<T>({
  records,
  columns,
  getRowId,
  onRowClick,
  groupBy,
  getGroupValue,
  getGroupLabel,
  loading,
  emptyMessage,
}: {
  records: T[];
  columns: ListColumn<T>[];
  getRowId: (record: T) => string;
  onRowClick?: (record: T) => void;
  groupBy?: string;
  getGroupValue?: (record: T, key: string) => string;
  getGroupLabel?: (value: string, key: string) => string;
  loading?: boolean;
  emptyMessage: string;
}) {
  const { t } = useTranslation();

  if (loading) return <LoadingSpinner />;

  if (records.length === 0) {
    return (
      <Card>
        <p className="text-foreground-muted">{emptyMessage}</p>
      </Card>
    );
  }

  const groups = buildGroups(records, groupBy, getGroupValue, getGroupLabel);
  const showDetail = Boolean(onRowClick);
  const visibleColumns = showDetail
    ? [...columns, { key: '_detail', header: t('common.detail') }]
    : columns;

  return (
    <Card padding="none">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-card-border text-start text-foreground-muted">
              {visibleColumns.map((column) => (
                <th
                  key={column.key}
                  className={`p-3 ${column.key === '_detail' ? 'text-end' : 'text-start'} ${column.className || ''}`}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <GroupRows
                key={group.key}
                group={group}
                columns={columns}
                getRowId={getRowId}
                onDetail={onRowClick}
                showHeader={Boolean(groupBy)}
                detailLabel={t('common.detail')}
              />
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function buildGroups<T>(
  records: T[],
  groupBy?: string,
  getGroupValue?: (record: T, key: string) => string,
  getGroupLabel?: (value: string, key: string) => string,
): { key: string; label: string; items: T[] }[] {
  if (!groupBy || !getGroupValue) {
    return [{ key: 'all', label: '', items: records }];
  }

  const map = new Map<string, T[]>();
  for (const record of records) {
    const value = getGroupValue(record, groupBy) || '—';
    const list = map.get(value) || [];
    list.push(record);
    map.set(value, list);
  }

  return Array.from(map.entries()).map(([value, items]) => ({
    key: value,
    label: getGroupLabel ? getGroupLabel(value, groupBy) : value,
    items,
  }));
}

function GroupRows<T>({
  group,
  columns,
  getRowId,
  onDetail,
  showHeader,
  detailLabel,
}: {
  group: { key: string; label: string; items: T[] };
  columns: ListColumn<T>[];
  getRowId: (record: T) => string;
  onDetail?: (record: T) => void;
  showHeader: boolean;
  detailLabel: string;
}) {
  const colSpan = columns.length + (onDetail ? 1 : 0);
  return (
    <>
      {showHeader && (
        <tr className="bg-background-secondary">
          <td
            colSpan={colSpan}
            className="p-2 px-3 text-xs font-semibold uppercase tracking-wider text-foreground-muted"
          >
            {group.label} ({group.items.length})
          </td>
        </tr>
      )}
      {group.items.map((record) => (
        <tr
          key={getRowId(record)}
          className="border-b border-card-border last:border-b-0 hover:bg-background-secondary/50 transition-colors"
        >
          {columns.map((column) => (
            <td key={column.key} className={`p-3 ${column.className || ''}`}>
              {column.render
                ? column.render(record)
                : String((record as Record<string, unknown>)[column.key] ?? '—')}
            </td>
          ))}
          {onDetail && (
            <td className="p-3 text-end">
              <Button size="sm" variant="secondary" onClick={() => onDetail(record)}>
                {detailLabel}
              </Button>
            </td>
          )}
        </tr>
      ))}
    </>
  );
}
