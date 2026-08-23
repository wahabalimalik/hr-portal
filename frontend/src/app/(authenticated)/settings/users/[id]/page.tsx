'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { HRUser, ServerNotRespondingError, api } from '@/lib/api';
import { Button, Card, FormView, LoadingSpinner } from '@/components/ui';
import { SetPasswordModal, UserForm } from '../UserForm';

export default function UserFormPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [user, setUser] = useState<HRUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sendingLink, setSendingLink] = useState(false);

  const load = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await api.getUser(params.id);
      setUser(res.user);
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

  const sendLink = async () => {
    if (!user) return;
    setSendingLink(true);
    setError('');
    setMessage('');
    try {
      const res = await api.sendUserPasswordLink(user.id);
      setUser(res.user);
      setMessage(res.message || t('settings.passwordLinkSent'));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSendingLink(false);
    }
  };

  if (loading) return <LoadingSpinner />;
  if (notFound || !user) {
    return (
      <Card>
        <p className="text-foreground-muted">{t('settings.emptyUsers')}</p>
        <div className="mt-4">
          <Link href="/settings/users">
            <Button variant="secondary">{t('common.back')}</Button>
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <FormView
      title={user.name}
      breadcrumbs={[
        { label: t('settings.usersTitle'), href: '/settings/users' },
        { label: user.name },
      ]}
      recordActions={[
        {
          key: 'setPassword',
          label: t('settings.setPassword'),
          onClick: () => setPasswordOpen(true),
        },
        {
          key: 'sendLink',
          label: sendingLink ? t('common.loading') : t('settings.sendPasswordLink'),
          onClick: sendLink,
          disabled: sendingLink,
        },
      ]}
      actions={
        <Link href="/settings/users">
          <Button variant="secondary">{t('common.back')}</Button>
        </Link>
      }
    >
      {message && (
        <div className="p-3 rounded-lg bg-success/10 text-success text-sm">{message}</div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
      )}
      <UserForm mode="edit" user={user} onUserChange={setUser} />
      <SetPasswordModal
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        userId={user.id}
        onSuccess={(next, text) => {
          setUser(next);
          setMessage(text);
        }}
      />
    </FormView>
  );
}
