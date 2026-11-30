import type { SelectHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

// A styled native <select>, not a Radix listbox — userEvent.selectOptions
// in the test suite only works against a real <select>.
export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-sm text-foreground shadow-sm",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}
