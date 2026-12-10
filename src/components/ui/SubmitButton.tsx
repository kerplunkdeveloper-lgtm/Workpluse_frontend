"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

type SubmitButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> & {
  /** Request in flight: shows a spinner, progress bar and loading label, and blocks double clicks. */
  loading?: boolean;
  /** Request finished: briefly shows an animated check. */
  success?: boolean;
  loadingText?: string;
  successText?: string;
  icon?: ReactNode;
  type?: "submit" | "button";
};

/**
 * The one primary action button for forms and approvals.
 * idle → loading (spinner + progress sweep) → success (green check), with hover sheen and press feedback.
 */
export default function SubmitButton({
  loading = false,
  success = false,
  loadingText = "Submitting…",
  successText = "Done",
  icon,
  type = "submit",
  disabled,
  className = "",
  children,
  ...rest
}: SubmitButtonProps) {
  const state = success ? "success" : loading ? "loading" : "idle";
  return (
    <button
      {...rest}
      type={type}
      data-state={state}
      disabled={disabled || loading || success}
      aria-busy={loading || undefined}
      className={`wp-submit inline-flex min-h-10 items-center justify-center rounded-xl px-5 py-2 text-sm font-semibold text-white ${className}`}
    >
      <span key={state} className="wp-submit-label">
        {state === "loading" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {state === "success" && (
          <svg className="wp-submit-check h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        )}
        {state === "idle" && icon}
        {state === "loading" ? loadingText : state === "success" ? successText : children}
      </span>
    </button>
  );
}
