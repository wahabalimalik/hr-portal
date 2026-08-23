'use client';

import Link from 'next/link';
import { ReactNode } from 'react';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { Button } from './Button';
import { Input } from './Input';

export type ListFilter = {
  key: string;
  label: string;
  options: { value: string; label: string }[];
};

export type GroupByOption = {
  value: string;
  label: string;
};

const compactSelectClass =
  'min-w-[140px] max-w-[200px] px-3 py-2.5 rounded-lg bg-input-bg text-foreground border border-input-border text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent';

export function ControlPanel({
  title,
  description,
  createHref,
  onCreate,
  canCreate = true,
  extraActions,
  search,
  onSearchChange,
  searchPlaceholder,
  filters = [],
  activeFilters = {},
  onFilterChange,
  groupByOptions = [],
  groupBy = '',
  onGroupByChange,
}: {
  title: string;
  description?: string;
  createHref?: string;
  onCreate?: () => void;
  canCreate?: boolean;
  extraActions?: ReactNode;
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  filters?: ListFilter[];
  activeFilters?: Record<string, string>;
  onFilterChange?: (key: string, value: string) => void;
  groupByOptions?: GroupByOption[];
  groupBy?: string;
  onGroupByChange?: (value: string) => void;
}) {
  const { t } = useTranslation();
  const showCreate = canCreate && (createHref || onCreate);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-foreground">{title}</h1>
        {description && (
          <p className="text-sm text-foreground-muted mt-1 max-w-2xl">{description}</p>
        )}
      </div>

      <div className="rounded-xl border border-card-border bg-card-bg p-3">
        <div className="flex flex-wrap items-center gap-2">
          {showCreate &&
            (createHref ? (
              <Link href={createHref}>
                <Button size="sm">{t('common.create')}</Button>
              </Link>
            ) : (
              <Button size="sm" onClick={onCreate}>
                {t('common.create')}
              </Button>
            ))}
          {extraActions}

          <div className="flex-1 min-w-[200px]">
            <Input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder || t('common.searchRecords')}
            />
          </div>

          {filters.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium uppercase tracking-wider text-foreground-muted">
                {t('common.filter')}
              </span>
              {filters.map((filter) => (
                <select
                  key={filter.key}
                  value={activeFilters[filter.key] || ''}
                  onChange={(e) => onFilterChange?.(filter.key, e.target.value)}
                  className={compactSelectClass}
                  aria-label={filter.label}
                >
                  <option value="">
                    {filter.label}: {t('common.all')}
                  </option>
                  {filter.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ))}
            </div>
          )}

          {groupByOptions.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium uppercase tracking-wider text-foreground-muted">
                {t('common.groupBy')}
              </span>
              <select
                value={groupBy}
                onChange={(e) => onGroupByChange?.(e.target.value)}
                className={compactSelectClass}
                aria-label={t('common.groupBy')}
              >
                <option value="">{t('common.none')}</option>
                {groupByOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
