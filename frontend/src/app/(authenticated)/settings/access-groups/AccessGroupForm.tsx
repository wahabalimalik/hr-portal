'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { AccessGroup, HRUser, MenuDefinition, api } from '@/lib/api';
import { Button, Card, Input } from '@/components/ui';

type FormState = {
  name: string;
  description: string;
  user_ids: string[];
  menu_keys: string[];
};

const emptyForm: FormState = {
  name: '',
  description: '',
  user_ids: [],
  menu_keys: [],
};

interface Props {
  mode: 'create' | 'edit';
  group?: AccessGroup;
}

export function AccessGroupForm({ mode, group }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const [form, setForm] = useState<FormState>(
    group
      ? {
          name: group.name,
          description: group.description || '',
          user_ids: [...group.user_ids],
          menu_keys: [...group.menu_keys],
        }
      : emptyForm,
  );
  const [users, setUsers] = useState<HRUser[]>([]);
  const [menus, setMenus] = useState<MenuDefinition[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.listUsers(), api.listMenus()])
      .then(([usersRes, menusRes]) => {
        setUsers(usersRes.users.filter((u) => !u.is_superuser));
        setMenus(menusRes.menus);
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  const toggleUser = (userId: string) => {
    setForm((prev) => ({
      ...prev,
      user_ids: prev.user_ids.includes(userId)
        ? prev.user_ids.filter((id) => id !== userId)
        : [...prev.user_ids, userId],
    }));
  };

  const toggleMenu = (menuKey: string) => {
    setForm((prev) => ({
      ...prev,
      menu_keys: prev.menu_keys.includes(menuKey)
        ? prev.menu_keys.filter((k) => k !== menuKey)
        : [...prev.menu_keys, menuKey],
    }));
  };

  const save = async () => {
    if (!form.name.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      if (mode === 'edit' && group) {
        await api.updateAccessGroup(group.id, form);
        router.push(`/settings/access-groups/${group.id}`);
      } else {
        const res = await api.createAccessGroup(form);
        router.push(`/settings/access-groups/${res.access_group.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async () => {
    if (!group || !confirm(t('settings.deleteGroupConfirm'))) return;
    try {
      await api.deleteAccessGroup(group.id);
      router.push('/settings/access-groups');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Card>
      <div className="space-y-5">
        <Input
          label={t('settings.groupName')}
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          required
        />
        <div>
          <label className="block text-sm font-medium text-foreground mb-1.5">
            {t('settings.groupDescription')}
          </label>
          <textarea
            className="w-full px-4 py-2.5 rounded-lg bg-input-bg text-foreground border border-input-border focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
            rows={2}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>

        <div>
          <h3 className="text-sm font-medium text-foreground mb-2">
            {t('settings.assignUsers')}
          </h3>
          <div className="border border-card-border rounded-lg p-3 max-h-48 overflow-y-auto space-y-2">
            {users.length === 0 ? (
              <p className="text-sm text-foreground-muted">{t('settings.emptyUsers')}</p>
            ) : (
              users.map((user) => (
                <label key={user.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.user_ids.includes(user.id)}
                    onChange={() => toggleUser(user.id)}
                  />
                  <span>
                    {user.name}{' '}
                    <span className="text-foreground-muted">({user.email})</span>
                  </span>
                </label>
              ))
            )}
          </div>
        </div>

        <div>
          <h3 className="text-sm font-medium text-foreground mb-2">
            {t('settings.assignMenus')}
          </h3>
          <div className="border border-card-border rounded-lg p-3 max-h-56 overflow-y-auto space-y-2">
            {menus.map((menu) => (
              <label key={menu.key} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.menu_keys.includes(menu.key)}
                  onChange={() => toggleMenu(menu.key)}
                />
                <span>
                  {menu.label}{' '}
                  <span className="text-foreground-muted font-mono text-xs">
                    ({menu.key})
                  </span>
                </span>
              </label>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
        )}

        <div className="flex justify-end gap-2 flex-wrap">
          {mode === 'edit' && (
            <Button variant="danger" onClick={remove}>
              {t('common.delete')}
            </Button>
          )}
          <Button variant="secondary" onClick={() => router.push('/settings/access-groups')}>
            {t('common.cancel')}
          </Button>
          <Button onClick={save} loading={submitting} disabled={!form.name.trim()}>
            {t('settings.saveGroup')}
          </Button>
        </div>
      </div>
    </Card>
  );
}
