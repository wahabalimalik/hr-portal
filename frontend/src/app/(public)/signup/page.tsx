'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, ServerNotRespondingError } from '@/lib/api';
import { Card, Input, Button } from '@/components/ui';

function SignupForm() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const emailFromUrl = searchParams.get('email') || '';

  const [email] = useState(emailFromUrl);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');

    if (password !== confirmPassword) {
      setIsSuccess(false);
      setMessage(t('auth.passwordMismatch'));
      return;
    }

    setLoading(true);
    try {
      const response = await api.signup(email, password);
      if (response.success) {
        setIsSuccess(true);
        setMessage(t('auth.signUpSuccess'));
        setTimeout(() => router.push('/login'), 2000);
      } else {
        setIsSuccess(false);
        setMessage(response.message);
      }
    } catch (err) {
      if (err instanceof ServerNotRespondingError) {
        router.push('/server-error');
      } else {
        setIsSuccess(false);
        setMessage('An error occurred. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md">
      <Card className="animate-scale-in">
        <div className="text-center mb-8">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-success/10 flex items-center justify-center">
            <svg className="w-8 h-8 text-success" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">
            {t('auth.createAccount')}
          </h1>
          <p className="text-foreground-muted">{t('auth.setYourPassword')}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <Input label={t('auth.email')} type="email" value={email} readOnly disabled className="opacity-70" />
          <Input
            label={t('auth.password')}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t('auth.setPassword')}
            required
            autoComplete="new-password"
            minLength={8}
          />
          <Input
            label={t('auth.confirmPassword')}
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder={t('auth.confirmPassword')}
            required
            autoComplete="new-password"
            minLength={8}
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

          <Button type="submit" variant="primary" fullWidth loading={loading} disabled={isSuccess}>
            {t('auth.signUpButton')}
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

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="w-full max-w-md"><Card>Loading...</Card></div>}>
      <SignupForm />
    </Suspense>
  );
}
