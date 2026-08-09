'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { PublicHoliday, ServerNotRespondingError, api } from '@/lib/api';
import { Badge, Button, Card, Input, LoadingSpinner, Modal } from '@/components/ui';

type FormState = {
  name_en: string;
  name_ar: string;
  date: string;
  is_active: boolean;
};

const emptyForm = (): FormState => ({
  name_en: '',
  name_ar: '',
  date: new Date().toISOString().slice(0, 10),
  is_active: true,
});

export default function SettingsPublicHolidaysPage() {
  const { t } = useTranslation();
  const router = useRouter();

  const [holidays, setHolidays] = useState<PublicHoliday[]>([]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listPublicHolidays({ year });
      setHolidays(res.public_holidays);
    } catch (err) {
      if (err instanceof ServerNotRespondingError) router.push('/server-error');
      else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [router, year]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    setForm({
      ...emptyForm(),
      date: `${year}-01-01`,
    });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (h: PublicHoliday) => {
    setEditingId(h.id);
    setForm({
      name_en: h.name_en,
      name_ar: h.name_ar || '',
      date: h.date?.slice(0, 10) || '',
      is_active: h.is_active,
    });
    setError('');
    setModalOpen(true);
  };

  const save = async () => {
    if (!form.name_en.trim() || !form.date) return;
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        name_en: form.name_en.trim(),
        name_ar: form.name_ar.trim() || undefined,
        date: form.date,
        is_active: form.is_active,
      };
      if (editingId) await api.updatePublicHoliday(editingId, payload);
      else await api.createPublicHoliday(payload);
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (h: PublicHoliday) => {
    if (!confirm(t('settings.deleteHolidayConfirm'))) return;
    try {
      await api.deletePublicHoliday(h.id);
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
            {t('settings.publicHolidaysTitle')}
          </h1>
          <p className="text-sm text-foreground-muted mt-1 max-w-2xl">
            {t('settings.publicHolidaysDesc')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <Input
            type="number"
            value={String(year)}
            onChange={(e) => setYear(Number(e.target.value) || new Date().getFullYear())}
            className="w-28"
          />
          <Button onClick={openCreate}>{t('settings.addHoliday')}</Button>
        </div>
      </div>

      {error && !modalOpen && (
        <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : holidays.length === 0 ? (
        <Card>
          <p className="text-foreground-muted">{t('settings.emptyHolidays')}</p>
        </Card>
      ) : (
        <Card padding="none">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-card-border text-foreground-muted">
                  <th className="p-3 text-start">{t('settings.holidayDate')}</th>
                  <th className="p-3 text-start">{t('settings.holidayNameEn')}</th>
                  <th className="p-3 text-start">{t('settings.holidayNameAr')}</th>
                  <th className="p-3 text-start">{t('common.status')}</th>
                  <th className="p-3 text-start">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {holidays.map((h) => (
                  <tr key={h.id} className="border-b border-card-border last:border-b-0">
                    <td className="p-3 font-medium">{h.date}</td>
                    <td className="p-3">{h.name_en}</td>
                    <td className="p-3">{h.name_ar || '—'}</td>
                    <td className="p-3">
                      <Badge variant={h.is_active ? 'success' : 'danger'} size="sm">
                        {h.is_active ? t('settings.active') : t('settings.inactive')}
                      </Badge>
                    </td>
                    <td className="p-3">
                      <div className="flex gap-2">
                        <Button size="sm" variant="secondary" onClick={() => openEdit(h)}>
                          {t('common.edit')}
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => remove(h)}>
                          {t('common.delete')}
                        </Button>
                      </div>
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
        title={editingId ? t('settings.editHoliday') : t('settings.addHoliday')}
        size="md"
      >
        <div className="space-y-4">
          <Input
            label={t('settings.holidayNameEn')}
            value={form.name_en}
            onChange={(e) => setForm({ ...form, name_en: e.target.value })}
            required
          />
          <Input
            label={t('settings.holidayNameAr')}
            value={form.name_ar}
            onChange={(e) => setForm({ ...form, name_ar: e.target.value })}
          />
          <Input
            type="date"
            label={t('settings.holidayDate')}
            value={form.date}
            onChange={(e) => setForm({ ...form, date: e.target.value })}
            required
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            />
            {t('settings.active')}
          </label>
          {error && (
            <div className="p-3 rounded-lg bg-danger/10 text-danger text-sm">{error}</div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={save}
              loading={submitting}
              disabled={!form.name_en.trim() || !form.date}
            >
              {t('common.save')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
