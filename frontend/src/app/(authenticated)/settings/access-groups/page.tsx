'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import {
  AccessGroup,
  HRUser,
  MenuDefinition,
  ServerNotRespondingError,
  api,
} from '@/lib/api';
import { Badge, Button, Card, Input, LoadingSpinner, Modal } from '@/components/ui';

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

export default function SettingsAccessGroupsPage() {
  const { t } = useTranslation();
  const router = useRouter();

  const [groups, setGroups] = useState<AccessGroup[]>([]);
  const [users, setUsers] = useState<HRUser[]>([]);
  const [menus, setMenus] = useState<MenuDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [groupsRes, usersRes, menusRes] = await Promise.all([
        api.listAccessGroups(),
        api.listUsers(),
        api.listMenus(),
      ]);
      setGroups(groupsRes.access_groups);
      setUsers(usersRes.users.filter((u) => !u.is_superuser));
      setMenus(menusRes.menus);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
      else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setError('');
    setModalOpen(true);
  };

  const openEdit = (group: AccessGroup) => {
    setEditingId(group.id);
    setForm({
      name: group.name,
      description: group.description || '',
      user_ids: [...group.user_ids],
      menu_keys: [...group.menu_keys],
    });
    setError('');
    setModalOpen(true);
  };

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
      if (editingId) {
        await api.updateAccessGroup(editingId, form);
      } else {
        await api.createAccessGroup(form);
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (group: AccessGroup) => {
    if (!confirm(t('settings.deleteGroupConfirm'))) return;
    try {
      await api.deleteAccessGroup(group.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            {t('settings.accessGroupsTitle')}
          </h1>
          <p className="text-sm text-foreground-muted mt-1 max-w-2xl">
            {t('settings.accessGroupsDesc')}
          </p>
        </div>
        <Button onClick={openCreate}>{t('settings.addGroup')}</Button>
      </div>

      {error && !modalOpen && (
        <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : groups.length === 0 ? (
        <Card>
          <p className="text-foreground-muted">{t('settings.emptyGroups')}</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {groups.map((group) => (
            <Card key={group.id}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-foreground">{group.name}</h2>
                  {group.description && (
                    <p className="text-sm text-foreground-muted mt-1">
                      {group.description}
                    </p>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => openEdit(group)}>
                    {t('common.edit')}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => remove(group)}>
                    {t('common.delete')}
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 mt-4">
                <Badge size="sm">
                  {t('settings.members')}: {group.user_count ?? group.user_ids.length}
                </Badge>
                <Badge size="sm" variant="warning">
                  {t('settings.menus')}: {group.menu_count ?? group.menu_keys.length}
                </Badge>
              </div>
              {group.menu_keys.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {group.menu_keys.map((key) => (
                    <span
                      key={key}
                      className="text-xs px-2 py-0.5 rounded bg-background-secondary text-foreground-muted"
                    >
                      {key}
                    </span>
                  ))}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? t('settings.editGroup') : t('settings.addGroup')}
        size="xl"
      >
        <div className="space-y-5 max-h-[70vh] overflow-y-auto pe-1">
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
            <div className="border border-card-border rounded-lg p-3 max-h-40 overflow-y-auto space-y-2">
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
            <div className="border border-card-border rounded-lg p-3 max-h-48 overflow-y-auto space-y-2">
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

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={save} loading={submitting} disabled={!form.name.trim()}>
              {t('settings.saveGroup')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
