"use client";

import React from "react";

export default function PageHeader({
  icon: Icon,
  title,
  description,
  badge,
  actions,
}: {
  icon?: React.ElementType;
  title: string;
  description?: string;
  badge?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="wp-page-header flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/90 pb-5 mb-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex flex-wrap items-center gap-3">
          {Icon && (
            <span className="wp-page-icon inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-indigo-600 shrink-0" aria-hidden="true">
              <Icon className="h-5 w-5" />
            </span>
          )}
          <span>{title}</span>
          {badge && (
            <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-semibold tracking-normal text-slate-600">
              {badge}
            </span>
          )}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-3xl text-xs sm:text-sm text-slate-500 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex w-full flex-wrap items-center gap-2.5 shrink-0 sm:w-auto sm:justify-end">
          {actions}
        </div>
      )}
    </div>
  );
}
