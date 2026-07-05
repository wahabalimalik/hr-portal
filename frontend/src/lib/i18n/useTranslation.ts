'use client';

import { useCallback } from 'react';
import { useAppSelector } from '../redux/hooks';
import { translations, TranslationKeys } from './translations';

type NestedKeyOf<T> = T extends object
  ? {
      [K in keyof T]: K extends string
        ? T[K] extends object
          ? `${K}.${NestedKeyOf<T[K]>}` | K
          : K
        : never;
    }[keyof T]
  : never;

type TranslationPath = NestedKeyOf<TranslationKeys>;

export function useTranslation() {
  const locale = useAppSelector((state) => state.language.locale);
  const t = translations[locale];

  const translate = useCallback(
    (path: TranslationPath): string => {
      const keys = path.split('.');
      let result: unknown = t;
      for (const key of keys) {
        if (result && typeof result === 'object' && key in result) {
          result = (result as Record<string, unknown>)[key];
        } else {
          return path;
        }
      }
      return typeof result === 'string' ? result : path;
    },
    [t],
  );

  return { t: translate, locale, translations: t };
}
