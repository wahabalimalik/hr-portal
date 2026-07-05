'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, ApiError, ServerNotRespondingError } from '@/lib/api';
import { Card, Input, Button } from '@/components/ui';

export default function SignupRequestPage() {
  const { t } = useTranslation();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [message, setMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setLoading(true);

    try {
      const response = await api.signupRequest(email, employeeCode);
      setIsSuccess(response.success);
      setMessage(response.message || (response.success ? t('auth.signUpLinkSent') : t('auth.invalidCredentials')));
    } catch (err) {
      if (err instanceof ServerNotRespondingError) {
        router.push('/server-error');
      } else if (err instanceof ApiError) {
        setIsSuccess(false);
        setMessage(err.message || t('auth.invalidCredentials'));
      } else {
        setIsSuccess(false);
        setMessage(t('auth.invalidCredentials'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md">
      <Card className="animate-scale-in">
        <div className="text-center mb-8">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-accent/10 flex items-center justify-center">
            <svg className="w-8 h-8 text-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"
              />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">
            {t('auth.signUpRequest')}
          </h1>
          <p className="text-foreground-muted">{t('auth.signUpRequestDesc')}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <Input
            label={t('auth.employeeCode')}
            type="text"
            value={employeeCode}
            onChange={(e) => setEmployeeCode(e.target.value.toUpperCase())}
            placeholder={t('auth.enterEmployeeCode')}
            required
            autoComplete="off"
          />

          <Input
            label={t('auth.email')}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('auth.enterEmail')}
            required
            autoComplete="email"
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
            {t('auth.requestSignUp')}
          </Button>
        </form>

        <div className="mt-6 text-center">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 text-sm text-primary hover:text-primary-hover transition-colors"
          >
            <svg
              className="w-4 h-4 rtl:rotate-180"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 19l-7-7 7-7"
              />
            </svg>
            {t('auth.backToLogin')}
          </Link>
        </div>
      </Card>
    </div>
  );
}
