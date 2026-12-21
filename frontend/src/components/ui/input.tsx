"use client";

import { forwardRef, useId } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  leftIcon?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, helperText, error, leftIcon, className, id, ...props },
  ref
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-message`;

  return (
    <div className="flex flex-col gap-1.5 w-full">
      {label && (
        <label
          htmlFor={inputId}
          className="text-sm font-medium text-stone-800"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {leftIcon && (
          <span
            className="absolute left-3 text-stone-400 pointer-events-none"
            aria-hidden="true"
          >
            {leftIcon}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error)}
          aria-describedby={error || helperText ? messageId : undefined}
          className={cn(
            "w-full h-10 rounded-xl border bg-surface px-3.5 text-sm text-foreground",
            "placeholder:text-stone-400 transition-colors",
            "focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand",
            "disabled:bg-surface-muted disabled:cursor-not-allowed",
            leftIcon ? "pl-10" : "",
            error ? "border-red-500 focus:ring-red-200 focus:border-red-500" : "border-border",
            className
          )}
          {...props}
        />
      </div>
      {error ? (
        <p id={messageId} className="text-xs text-red-600" role="alert">
          {error}
        </p>
      ) : (
        helperText && (
          <p id={messageId} className="text-xs text-stone-500">
            {helperText}
          </p>
        )
      )}
    </div>
  );
});
