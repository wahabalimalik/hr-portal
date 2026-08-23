'use client';

import { useCallback, useState } from 'react';

export function useListControls() {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [groupBy, setGroupBy] = useState('');

  const setFilter = useCallback((key: string, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }, []);

  return { search, setSearch, filters, setFilter, groupBy, setGroupBy };
}

export function applyListControls<T>(
  records: T[],
  options: {
    search: string;
    getSearchText: (record: T) => string;
    filters?: Record<string, string>;
    getFilterValue?: (record: T, key: string) => string;
  },
): T[] {
  const query = options.search.trim().toLowerCase();
  return records.filter((record) => {
    if (query && !options.getSearchText(record).toLowerCase().includes(query)) {
      return false;
    }
    if (options.filters && options.getFilterValue) {
      for (const [key, value] of Object.entries(options.filters)) {
        if (value && options.getFilterValue(record, key) !== value) return false;
      }
    }
    return true;
  });
}

export function uniqueOptions<T>(
  records: T[],
  getValue: (record: T) => string | null | undefined,
  getLabel?: (value: string) => string,
): { value: string; label: string }[] {
  const seen = new Set<string>();
  const options: { value: string; label: string }[] = [];
  for (const record of records) {
    const value = (getValue(record) || '').trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    options.push({ value, label: getLabel ? getLabel(value) : value });
  }
  return options.sort((a, b) => a.label.localeCompare(b.label));
}
