import type { LabelHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

// Wraps its children (text + the field) by nesting, the same way the
// app's forms already associate labels — getByLabelText in the test
// suite relies on that implicit association, so this stays a plain
// <label>, not a Radix/aria-labelledby pattern.
export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("flex flex-col gap-1.5 text-sm font-medium text-foreground", className)} {...props} />;
}
