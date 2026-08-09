'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { api, Employee, HRUser, ServerNotRespondingError } from '@/lib/api';
import { Badge, Button, Card, Input, LoadingSpinner, Modal, Select } from '@/components/ui';

export default function SettingsUsersPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const currentUser = useAppSelector((state) => state.auth.user);
  const isSuperuser =
    useAppSelector((state) => state.menus.isSuperuser) ||
    Boolean(currentUser?.is_superuser);

  const [users, setUsers] = useState<HRUser[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [available, setAvailable] = useState<Employee[]>([]);
  const [employeeId, setEmployeeId] = useState('');
  const [role, setRole] = useState('employee');
  const [makeSuperuser, setMakeSuperuser] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listUsers(search || undefined);
      setUsers(res.users);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
    } finally {
      setLoading(false);
    }
  }, [router, search]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = async () => {
    setError('');
    setEmployeeId('');
    setRole('employee');
    setMakeSuperuser(false);
    try {
      const res = await api.listAvailableEmployees();
      setAvailable(res.employees);
      setModalOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const createUser = async () => {
    if (!employeeId) return;
    setSubmitting(true);
    setError('');
    try {
      await api.createUser({
        employee_id: employeeId,
        role,
        is_superuser: makeSuperuser,
      });
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActive = async (user: HRUser) => {
    try {
      await api.updateUser(user.id, { is_active: !user.is_active });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const updateRole = async (user: HRUser, nextRole: string) => {
    try {
      await api.updateUser(user.id, { role: nextRole });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t('settings.usersTitle')}</h1>
          <p className="text-sm text-foreground-muted mt-1 max-w-2xl">
            {t('settings.usersDesc')}
          </p>
        </div>
        <Button onClick={openCreate}>{t('settings.addUser')}</Button>
      </div>

      <Card padding="sm">
        <Input
          placeholder={t('common.search')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </Card>

      {error && (
        <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : users.length === 0 ? (
        <Card>
          <p className="text-foreground-muted">{t('settings.emptyUsers')}</p>
        </Card>
      ) : (
        <Card padding="none">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-card-border text-start text-foreground-muted">
                  <th className="p-3 text-start">{t('auth.employeeCode')}</th>
                  <th className="p-3 text-start">{t('employees.fullName')}</th>
                  <th className="p-3 text-start">{t('employees.email')}</th>
                  <th className="p-3 text-start">{t('settings.role')}</th>
                  <th className="p-3 text-start">{t('common.status')}</th>
                  <th className="p-3 text-start">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr
                    key={user.id}
                    className="border-b border-card-border last:border-b-0"
                  >
                    <td className="p-3 font-mono text-xs">{user.employee_code}</td>
                    <td className="p-3 font-medium">
                      {user.name}
                      {user.is_superuser && (
                        <Badge variant="warning" size="sm" className="ms-2">
                          {t('settings.superuser')}
                        </Badge>
                      )}
                    </td>
                    <td className="p-3 text-foreground-muted">{user.email}</td>
                    <td className="p-3">
                      <select
                        className="bg-input-bg border border-input-border rounded-md px-2 py-1 text-sm"
                        value={user.role}
                        onChange={(e) => updateRole(user, e.target.value)}
                        disabled={user.is_superuser}
                      >
                        <option value="employee">employee</option>
                        <option value="manager">manager</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        <Badge
                          variant={user.is_active ? 'success' : 'danger'}
                          size="sm"
                        >
                          {user.is_active ? t('settings.active') : t('settings.inactive')}
                        </Badge>
                        <Badge
                          variant={user.is_activated ? 'success' : 'warning'}
                          size="sm"
                        >
                          {user.is_activated
                            ? t('settings.activated')
                            : t('settings.pendingActivation')}
                        </Badge>
                      </div>
                    </td>
                    <td className="p-3">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => toggleActive(user)}
                        disabled={user.is_superuser && user.is_active}
                      >
                        {user.is_active ? t('settings.inactive') : t('settings.active')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t('settings.addUser')}
        size="md"
      >
        <div className="space-y-4">
          {available.length === 0 ? (
            <p className="text-sm text-foreground-muted">
              {t('settings.noEmployeesAvailable')}
            </p>
          ) : (
            <>
              <Select
                label={t('settings.selectEmployee')}
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                options={[
                  { value: '', label: '-' },
                  ...available.map((e) => ({
                    value: e.id,
                    label: `${e.full_name} (${e.employee_code})`,
                  })),
                ]}
              />
              <Select
                label={t('settings.role')}
                value={role}
                onChange={(e) => setRole(e.target.value)}
                options={[
                  { value: 'employee', label: 'employee' },
                  { value: 'manager', label: 'manager' },
                  { value: 'admin', label: 'admin' },
                ]}
              />
              {isSuperuser && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={makeSuperuser}
                    onChange={(e) => setMakeSuperuser(e.target.checked)}
                  />
                  {t('settings.superuser')}
                </label>
              )}
            </>
          )}
          {error && (
            <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={createUser}
              loading={submitting}
              disabled={!employeeId || available.length === 0}
            >
              {t('common.create')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
