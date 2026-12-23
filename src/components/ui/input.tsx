import * as React from "react";
import { InfoHint } from "./info-hint";
import { cn } from "@/lib/utils";

const field =
  "w-full rounded-[8px] border border-border bg-card px-3 text-foreground shadow-sm placeholder:text-muted/70 focus-visible:border-primary disabled:opacity-60 aria-[invalid=true]:border-danger";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...p }, ref) => <input ref={ref} className={cn(field, "h-10 pointer-coarse:h-11", className)} {...p} />,
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...p }, ref) => <textarea ref={ref} className={cn(field, "min-h-24 py-2", className)} {...p} />,
);
Textarea.displayName = "Textarea";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...p }, ref) => <select ref={ref} className={cn(field, "h-10 pr-8 pointer-coarse:h-11", className)} {...p} />,
);
Select.displayName = "Select";

export function Label({ className, ...p }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("mb-1.5 block text-sm font-medium", className)} {...p} />;
}

/** Label + control + inline error. Give the control id={htmlFor} and aria-describedby={`${htmlFor}-error`}. */
export function Field({ label, error, hint, htmlFor, required, children }: { label: string; error?: string; hint?: string; htmlFor?: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex min-h-6 items-center gap-1.5">
        <Label htmlFor={htmlFor} className="mb-0">{label}</Label>
        {/* The star is for the eye; a screen reader hears "required" from the control. */}
        {required && <span aria-hidden className="-ml-0.5 text-base leading-none text-danger">*</span>}
        {/* A word or two ("Optional") stays visible; an explanation waits behind the bulb. */}
        {hint && (hint.length <= 24 ? <span className="text-xs text-muted">({hint})</span> : <InfoHint>{hint}</InfoHint>)}
      </div>
      {required
        ? React.Children.map(children, (c, i) => (i === 0 && React.isValidElement<{ "aria-required"?: boolean }>(c) ? React.cloneElement(c, { "aria-required": true }) : c))
        : children}
      {error && <p id={htmlFor ? `${htmlFor}-error` : undefined} role="alert" className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}
