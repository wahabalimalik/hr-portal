'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '@/lib/i18n/useTranslation';

export type FormAction = {
  key: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
};

export function FormActionPanel({ actions = [] }: { actions?: FormAction[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border border-card-border bg-card-bg text-foreground hover:bg-background-secondary transition-colors"
      >
        {t('common.actions')}
        <svg
          className={`w-4 h-4 text-foreground-muted transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div className="absolute end-0 z-20 mt-1 min-w-[220px] rounded-xl border border-card-border bg-card-bg shadow-lg py-1">
          {actions.length === 0 ? (
            <p className="px-3 py-2 text-sm text-foreground-muted">{t('common.noActions')}</p>
          ) : (
            actions.map((action) => (
              <button
                key={action.key}
                type="button"
                disabled={action.disabled}
                onClick={() => {
                  setOpen(false);
                  action.onClick();
                }}
                className={`w-full text-start px-3 py-2 text-sm transition-colors disabled:opacity-50 ${
                  action.danger
                    ? 'text-danger hover:bg-danger/10'
                    : 'text-foreground hover:bg-background-secondary'
                }`}
              >
                {action.label}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
