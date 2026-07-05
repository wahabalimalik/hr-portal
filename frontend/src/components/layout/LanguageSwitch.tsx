'use client';

import { useAppDispatch, useAppSelector } from '@/lib/redux/hooks';
import { toggleLanguage } from '@/lib/redux/slices/languageSlice';

export function LanguageSwitch() {
  const dispatch = useAppDispatch();
  const locale = useAppSelector((state) => state.language.locale);

  return (
    <button
      onClick={() => dispatch(toggleLanguage())}
      className="px-3 py-1.5 rounded-lg hover:bg-card-bg transition-colors text-sm font-medium text-foreground"
      aria-label={locale === 'en' ? 'Switch to Arabic' : 'Switch to English'}
    >
      {locale === 'en' ? 'العربية' : 'English'}
    </button>
  );
}
