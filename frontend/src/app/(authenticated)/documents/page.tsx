'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, EmployeeDocument, ServerNotRespondingError } from '@/lib/api';
import { Badge, Card, LoadingSpinner } from '@/components/ui';

export default function DocumentsPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';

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

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-foreground">
        {isAdmin ? t('documents.allDocuments') : t('documents.myDocuments')}
      </h1>

      {loading ? (
        <LoadingSpinner />
      ) : documents.length === 0 ? (
        <Card>
          <p className="text-foreground-muted">{t('documents.empty')}</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {documents.map((d) => (
            <Card key={d.id}>
              <div className="flex items-start justify-between gap-2 mb-2">
                <h3 className="text-base font-semibold text-foreground line-clamp-2">{d.title}</h3>
                <Badge size="sm" variant="info">
                  {t(`documents.${d.document_type}` as never)}
                </Badge>
              </div>
              {d.filename && (
                <p className="text-xs text-foreground-muted font-mono truncate">{d.filename}</p>
              )}
              <p className="text-xs text-foreground-muted mt-2">
                {t('documents.uploadedAt')}: {d.uploaded_at?.slice(0, 10) || '-'}
              </p>
              {d.notes && <p className="text-sm text-foreground mt-2 line-clamp-3">{d.notes}</p>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
