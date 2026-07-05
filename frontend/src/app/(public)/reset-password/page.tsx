'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, ApiError, ServerNotRespondingError } from '@/lib/api';
import { Card, Input, Button } from '@/components/ui';

function ResetPasswordForm() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isValidating, setIsValidating] = useState(true);

  useEffect(() => {
    const emailParam = searchParams.get('email');
    const tokenParam = searchParams.get('token');

    if (emailParam && tokenParam) {
      setEmail(emailParam);
      setToken(tokenParam);
    } else {
      setMessage(t('auth.invalidResetLink'));
    }
    setIsValidating(false);
  }, [searchParams, t]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');

    if (newPassword !== confirmPassword) {
      setIsSuccess(false);
      setMessage(t('auth.passwordsDoNotMatch'));
      return;
    }
    if (newPassword.length < 8) {
      setIsSuccess(false);
      setMessage(t('auth.passwordTooShort'));
      return;
    }

    setLoading(true);
    try {
      const response = await api.resetPassword(email, token, newPassword);
      if (response.success) {
        setIsSuccess(true);
        setMessage(response.message || t('auth.passwordResetSuccess'));
        setTimeout(() => router.push('/login'), 2000);
      } else {
        setIsSuccess(false);
        setMessage(response.message || t('auth.passwordResetFailed'));
      }
    } catch (err) {
      if (err instanceof ServerNotRespondingError) {
        router.push('/server-error');
      } else if (err instanceof ApiError) {
        setIsSuccess(false);
        setMessage(err.message || t('auth.passwordResetFailed'));
      } else {
        setIsSuccess(false);
        setMessage(t('auth.passwordResetFailed'));
      }
    } finally {
      setLoading(false);
    }
  };

  if (isValidating) {
    return (
      <div className="w-full max-w-md">
        <Card className="animate-scale-in">
          <div className="text-center py-8">
            <div className="w-10 h-10 border-4 border-primary/30 border-t-primary rounded-full animate-spin mx-auto" />
            <p className="mt-4 text-foreground-muted">{t('common.loading')}</p>
          </div>
        </Card>
      </div>
    );
  }

  if (!email || !token) {
    return (
      <div className="w-full max-w-md">
        <Card className="animate-scale-in">
          <div className="text-center mb-8">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-danger/10 flex items-center justify-center">
              <svg className="w-8 h-8 text-danger" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-foreground mb-2">
              {t('auth.invalidResetLink')}
            </h1>
            <p className="text-foreground-muted">{t('auth.invalidResetLinkDesc')}</p>
          </div>
          <div className="mt-6 text-center">
            <Link
              href="/forgot-password"
              className="inline-flex items-center gap-2 text-sm text-primary hover:text-primary-hover transition-colors"
            >
              {t('auth.requestNewResetLink')}
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md">
      <Card className="animate-scale-in">
        <div className="text-center mb-8">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-primary/10 flex items-center justify-center">
            <svg className="w-8 h-8 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"
              />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">
            {t('auth.resetPassword')}
          </h1>
          <p className="text-foreground-muted">{t('auth.resetPasswordNewDesc')}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <Input label={t('auth.email')} type="email" value={email} disabled autoComplete="email" />
          <Input
            label={t('auth.newPassword')}
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder={t('auth.enterNewPassword')}
            required
            autoComplete="new-password"
          />
          <Input
            label={t('auth.confirmPassword')}
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder={t('auth.confirmNewPassword')}
            required
            autoComplete="new-password"
          />

          {message && (
            <div
              className={`p-3 rounded-lg text-sm ${
                isSuccess ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'
              }`}
            >
              {message}
            </div>
          )}

          <Button type="submit" variant="accent" fullWidth loading={loading}>
            {t('auth.resetPasswordButton')}
          </Button>
        </form>

        <div className="mt-6 text-center">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 text-sm text-primary hover:text-primary-hover transition-colors"
          >
            <svg className="w-4 h-4 rtl:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            {t('auth.backToLogin')}
          </Link>
        </div>
      </Card>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="w-full max-w-md"><Card>Loading...</Card></div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
