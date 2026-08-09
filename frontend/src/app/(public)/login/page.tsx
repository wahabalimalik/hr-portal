'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAppDispatch } from '@/lib/redux/hooks';
import { setUser } from '@/lib/redux/slices/authSlice';
import { setMenus } from '@/lib/redux/slices/menusSlice';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, ServerNotRespondingError } from '@/lib/api';
import { Card, Input, Button } from '@/components/ui';
import Cookies from 'js-cookie';

export default function LoginPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const dispatch = useAppDispatch();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await api.login(email, password);

      if (response.success && response.user) {
        if (response.requires_password_setup) {
          router.push(`/set-password?email=${encodeURIComponent(email)}`);
          return;
        }
        Cookies.set('session', JSON.stringify(response.user), {
          expires: 7,
          sameSite: 'Lax',
          secure: window.location.protocol === 'https:',
          path: '/',
        });
        dispatch(setUser(response.user));
        try {
          const menus = await api.getMyMenus();
          dispatch(
            setMenus({ menus: menus.menus, is_superuser: menus.is_superuser }),
          );
        } catch {
          // Sidebar will retry via provider on next full load
        }
        router.push('/dashboard');
      } else {
        setError(response.message || t('auth.wrongCredentials'));
      }
    } catch (err) {
      if (err instanceof ServerNotRespondingError) {
        router.push('/server-error');
      } else {
        setError(t('auth.wrongCredentials'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md">
      <Card className="animate-scale-in">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-16 h-16 mb-4 rounded-2xl bg-gradient-to-br from-primary to-accent flex items-center justify-center text-white font-bold text-2xl">
            HR
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-1">
            {t('auth.welcomeBack')}
          </h1>
          <p className="text-foreground-muted">{t('auth.signInToContinue')}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <Input
            label={t('auth.email')}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('auth.enterEmail')}
            required
            autoComplete="email"
          />

          <Input
            label={t('auth.password')}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t('auth.enterPassword')}
            required
            autoComplete="current-password"
          />

          {error && (
            <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
          )}

          <Button type="submit" fullWidth loading={loading}>
            {t('auth.loginButton')}
          </Button>
        </form>

        <div className="mt-6 space-y-3">
          <div className="text-center">
            <Link
              href="/forgot-password"
              className="text-sm text-primary hover:text-primary-hover transition-colors"
            >
              {t('auth.forgotPassword')}
            </Link>
          </div>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-card-border" />
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-2 bg-card-bg text-foreground-muted">
                {t('auth.or')}
              </span>
            </div>
          </div>

          <div className="text-center">
            <span className="text-foreground-muted text-sm">
              {t('auth.dontHaveAccount')}{' '}
            </span>
            <Link
              href="/signup-request"
              className="text-sm text-primary hover:text-primary-hover transition-colors"
            >
              {t('auth.signUpRequest')}
            </Link>
          </div>
        </div>
      </Card>

      <div className="mt-6 text-center text-sm text-foreground-muted">
        <p>HR Portal</p>
      </div>
    </div>
  );
}
