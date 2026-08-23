'use client';

import { ReactNode } from 'react';
import { Breadcrumb } from './Breadcrumb';
import { FormAction, FormActionPanel } from './FormActionPanel';

export function FormView({
  title,
  breadcrumbs,
  actions,
  recordActions,
  showActionPanel = false,
  children,
}: {
  title: string;
  breadcrumbs: { label: string; href?: string }[];
  actions?: ReactNode;
  recordActions?: FormAction[];
  showActionPanel?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <Breadcrumb items={breadcrumbs} />
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-foreground">{title}</h1>
        <div className="flex items-center gap-2 flex-wrap">
          {(showActionPanel || recordActions) && (
            <FormActionPanel actions={recordActions} />
          )}
          {actions}
        </div>
      </div>
      {children}
    </div>
  );
}
