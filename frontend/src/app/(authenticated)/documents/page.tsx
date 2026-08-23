'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { applyListControls, uniqueOptions, useListControls } from '@/lib/listControls';
import { api, EmployeeDocument, ServerNotRespondingError } from '@/lib/api';
import { Badge, ControlPanel, ListView } from '@/components/ui';

export default function DocumentsPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';
  const { search, setSearch, filters, setFilter, groupBy, setGroupBy } = useListControls();

  const [documents, setDocuments] = useState<EmployeeDocument[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = isAdmin ? await api.listDocuments() : await api.myDocuments();
      setDocuments(res.documents);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, router]);

  useEffect(() => {
    load();
  }, [load]);

  const typeLabel = (type: string) => t(`documents.${type}` as never);

  const records = useMemo(
    () =>
      applyListControls(documents, {
        search,
        getSearchText: (d) => `${d.title} ${d.filename || ''} ${d.document_type} ${d.notes || ''}`,
        filters,
        getFilterValue: (d, key) => (key === 'type' ? d.document_type : ''),
      }),
    [documents, filters, search],
  );

  return (
    <div className="space-y-6">
      <ControlPanel
        title={isAdmin ? t('documents.allDocuments') : t('documents.myDocuments')}
        canCreate={false}
        search={search}
        onSearchChange={setSearch}
        filters={[
          {
            key: 'type',
            label: t('documents.documentType'),
            options: uniqueOptions(documents, (d) => d.document_type, typeLabel),
          },
        ]}
        activeFilters={filters}
        onFilterChange={setFilter}
        groupByOptions={[
          { value: 'type', label: t('documents.documentType') },
          { value: 'employee', label: t('employees.fullName') },
        ]}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
      />

      <ListView
        records={records}
        loading={loading}
        emptyMessage={t('documents.empty')}
        getRowId={(d) => d.id}
        groupBy={groupBy}
        getGroupValue={(d, key) =>
          key === 'employee' ? d.employee_id : d.document_type
        }
        getGroupLabel={(value, key) => (key === 'type' ? typeLabel(value) : value)}
        columns={[
          { key: 'title', header: t('documents.title2'), className: 'font-medium' },
          {
            key: 'document_type',
            header: t('documents.documentType'),
            render: (d) => (
              <Badge size="sm" variant="info">
                {typeLabel(d.document_type)}
              </Badge>
            ),
          },
          {
            key: 'filename',
            header: t('documents.filename'),
            className: 'font-mono text-xs text-foreground-muted',
            render: (d) => d.filename || '—',
          },
          {
            key: 'uploaded_at',
            header: t('documents.uploadedAt'),
            render: (d) => d.uploaded_at?.slice(0, 10) || '—',
          },
        ]}
      />
    </div>
  );
}
