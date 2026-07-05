'use client';

import { useEffect } from 'react';
import { useAppSelector } from '@/lib/redux/hooks';

export function DocumentTitle() {
  const company = useAppSelector((state) => state.auth.company);

  useEffect(() => {
    if (company?.name) {
      document.title = `${company.name} - HR Portal`;
    } else {
      document.title = 'HR Portal';
    }
  }, [company?.name]);

  return null;
}
