'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { Employee, HRUser, api } from '@/lib/api';
import { Badge, Button, Card, Input, Modal, Select } from '@/components/ui';

const ROLE_OPTIONS = [
  { value: 'employee', label: 'employee' },
  { value: 'manager', label: 'manager' },
  { value: 'admin', label: 'admin' },
];

interface Props {
  mode: 'create' | 'edit';
  user?: HRUser;
  onUserChange?: (user: HRUser) => void;
}

export function UserForm({ mode, user, onUserChange }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const currentUser = useAppSelector((state) => state.auth.user);
  const isSuperuser =
    useAppSelector((state) => state.menus.isSuperuser) ||
    Boolean(currentUser?.is_superuser);

  const [available, setAvailable] = useState<Employee[]>([]);
  const [employeeId, setEmployeeId] = useState('');
  const [role, setRole] = useState(user?.role || 'employee');
  const [makeSuperuser, setMakeSuperuser] = useState(Boolean(user?.is_superuser));
  const [isActive, setIsActive] = useState(user?.is_active !== false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (mode !== 'create') return;
    api
      .listAvailableEmployees()
      .then((res) => setAvailable(res.employees))
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [mode]);

  useEffect(() => {
    if (!user) return;
    setRole(user.role || 'employee');
    setMakeSuperuser(Boolean(user.is_superuser));
    setIsActive(user.is_active !== false);
  }, [user]);

  const selectedEmployee = available.find((emp) => emp.id === employeeId);
  const linked = user?.employee;

  const save = async () => {
    setSubmitting(true);
    setError('');
    setMessage('');
    try {
      if (mode === 'create') {
        if (!employeeId) return;
        const res = await api.createUser({
          employee_id: employeeId,
          role,
          is_superuser: makeSuperuser,
        });
        router.push(`/settings/users/${res.user.id}`);
        return;
      }
      if (!user) return;
      const res = await api.updateUser(user.id, {
        role,
        is_active: isActive,
        is_superuser: makeSuperuser,
      });
      onUserChange?.(res.user);
      setMessage(t('common.save'));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {mode === 'edit' && user && (
        <IdentityHero user={user} role={role} isActive={isActive} />
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <Card className="xl:col-span-7">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground-muted mb-4">
            {mode === 'create' ? t('settings.selectEmployee') : t('settings.identity')}
          </h2>

          {mode === 'create' ? (
            <div className="space-y-4">
              <p className="text-sm text-foreground-muted">{t('settings.chooseEmployeeHint')}</p>
              {available.length === 0 ? (
                <p className="text-sm text-foreground-muted">
                  {t('settings.noEmployeesAvailable')}
                </p>
              ) : (
                <Select
                  label={t('settings.selectEmployee')}
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  options={[
                    { value: '', label: '-' },
                    ...available.map((emp) => ({
                      value: emp.id,
                      label: `${emp.full_name} (${emp.employee_code})`,
                    })),
                  ]}
                />
              )}
              {selectedEmployee && <EmployeePreview employee={selectedEmployee} />}
            </div>
          ) : linked ? (
            <EmployeePreview employee={linked} showOpen />
          ) : (
            <div className="space-y-3">
              <Field label={t('employees.fullName')} value={user?.name || '—'} />
              <Field label={t('settings.loginEmail')} value={user?.email || '—'} />
              <Field label={t('auth.employeeCode')} value={user?.employee_code || '—'} />
            </div>
          )}
        </Card>

        <Card className="xl:col-span-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground-muted mb-4">
            {t('settings.accountAccess')}
          </h2>
          <div className="space-y-4">
            <Select
              label={t('settings.role')}
              value={role}
              onChange={(e) => setRole(e.target.value)}
              options={ROLE_OPTIONS}
              disabled={Boolean(user?.is_superuser)}
            />

            {mode === 'edit' && (
              <ToggleRow
                checked={isActive}
                onChange={setIsActive}
                disabled={Boolean(user?.is_superuser && user?.is_active)}
                title={t('settings.active')}
                description={
                  isActive ? t('settings.active') : t('settings.inactive')
                }
              />
            )}

            {isSuperuser && (
              <ToggleRow
                checked={makeSuperuser}
                onChange={setMakeSuperuser}
                title={t('settings.superuser')}
                description={t('settings.fullAccess')}
              />
            )}

            {mode === 'edit' && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                <Badge variant={user?.is_activated ? 'success' : 'warning'} size="sm">
                  {user?.is_activated
                    ? t('settings.activated')
                    : t('settings.pendingActivation')}
                </Badge>
                <Badge variant={isActive ? 'success' : 'danger'} size="sm">
                  {isActive ? t('settings.active') : t('settings.inactive')}
                </Badge>
                {makeSuperuser && (
                  <Badge variant="warning" size="sm">
                    {t('settings.superuser')}
                  </Badge>
                )}
              </div>
            )}
          </div>
        </Card>
      </div>

      {mode === 'edit' && user && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <Card className="xl:col-span-7">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground-muted mb-4">
              {t('settings.accessGroups')}
            </h2>
            {user.is_superuser ? (
              <p className="text-sm text-foreground-muted">{t('settings.fullAccess')}</p>
            ) : user.access_groups && user.access_groups.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {user.access_groups.map((group) => (
                  <Link
                    key={group.id}
                    href={`/settings/access-groups/${group.id}`}
                    className="px-3 py-1.5 rounded-full text-sm bg-background-secondary border border-card-border hover:border-primary hover:text-primary transition-colors"
                  >
                    {group.name}
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-sm text-foreground-muted">{t('settings.noAccessGroups')}</p>
            )}
          </Card>

          <Card className="xl:col-span-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground-muted mb-4">
              {t('settings.recordInfo')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label={t('settings.loginEmail')} value={user.email} />
              <Field label={t('auth.employeeCode')} value={user.employee_code} />
              <Field label={t('settings.createdAt')} value={formatWhen(user.created_at)} />
              <Field label={t('settings.updatedAt')} value={formatWhen(user.updated_at)} />
            </div>
          </Card>
        </div>
      )}

      {message && (
        <div className="p-3 rounded-lg bg-success/10 text-success text-sm">{message}</div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => router.push('/settings/users')}>
          {t('common.cancel')}
        </Button>
        <Button
          onClick={save}
          loading={submitting}
          disabled={mode === 'create' && (!employeeId || available.length === 0)}
        >
          {mode === 'create' ? t('common.create') : t('common.save')}
        </Button>
      </div>
    </div>
  );
}

function IdentityHero({
  user,
  role,
  isActive,
}: {
  user: HRUser;
  role: string;
  isActive: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-4 flex-wrap">
        <div
          className={`h-16 w-16 rounded-2xl flex items-center justify-center text-lg font-bold text-white ${avatarTone(role)}`}
        >
          {initials(user.name)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-semibold text-foreground truncate">{user.name}</h2>
            <Badge variant={isActive ? 'success' : 'danger'} size="sm">
              {isActive ? t('settings.active') : t('settings.inactive')}
            </Badge>
            <Badge variant={user.is_activated ? 'success' : 'warning'} size="sm">
              {user.is_activated ? t('settings.activated') : t('settings.pendingActivation')}
            </Badge>
          </div>
          <p className="text-sm text-foreground-muted mt-1">
            {user.email} · {user.employee_code} · {role}
          </p>
        </div>
      </div>
    </Card>
  );
}

function EmployeePreview({
  employee,
  showOpen,
}: {
  employee: Employee;
  showOpen?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="rounded-xl border border-card-border bg-background-secondary/60 p-4">
      <div className="text-xs uppercase tracking-wider text-foreground-muted mb-2">
        {t('settings.linkedEmployee')}
      </div>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="font-medium text-foreground">{employee.full_name}</div>
          <div className="text-sm text-foreground-muted mt-1">
            {employee.employee_code}
            {employee.job_title ? ` · ${employee.job_title}` : ''}
            {employee.department_name ? ` · ${employee.department_name}` : ''}
          </div>
          <div className="text-sm text-foreground-muted">{employee.email}</div>
        </div>
        {showOpen && (
          <Link href={`/employees/${employee.id}`}>
            <Button size="sm" variant="secondary">
              {t('settings.openEmployee')}
            </Button>
          </Link>
        )}
      </div>
    </div>
  );
}

function ToggleRow({
  checked,
  onChange,
  title,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  title: string;
  description: string;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input
        type="checkbox"
        className="mt-1"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="font-medium text-foreground">{title}</span>
        <span className="block text-foreground-muted mt-0.5">{description}</span>
      </span>
    </label>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wider text-foreground-muted mb-1">{label}</div>
      <div className="text-sm text-foreground">{value}</div>
    </div>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

function avatarTone(role: string): string {
  if (role === 'admin') return 'bg-danger';
  if (role === 'manager') return 'bg-warning';
  return 'bg-primary';
}

function formatWhen(value?: string | null): string {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

export function SetPasswordModal({
  open,
  onClose,
  userId,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  userId: string;
  onSuccess: (user: HRUser, message: string) => void;
}) {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (password !== confirm) {
      setError(t('auth.passwordsDoNotMatch'));
      return;
    }
    if (password.length < 8) {
      setError(t('auth.passwordTooShort'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await api.setUserPassword(userId, password);
      setPassword('');
      setConfirm('');
      onSuccess(res.user, res.message || t('settings.passwordSetSuccess'));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={open} onClose={onClose} title={t('settings.setPassword')} size="md">
      <div className="space-y-4">
        <p className="text-sm text-foreground-muted">{t('settings.setPasswordDesc')}</p>
        <Input
          type="password"
          label={t('settings.newPassword')}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
        />
        <Input
          type="password"
          label={t('settings.confirmNewPassword')}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="new-password"
        />
        {error && (
          <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={submit} loading={submitting} disabled={!password || !confirm}>
            {t('settings.setPassword')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
