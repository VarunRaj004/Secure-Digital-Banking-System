import type { HTMLAttributes } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { cn } from "../../lib/utils";

type Variant = "destructive" | "success";

const variantClasses: Record<Variant, string> = {
  destructive: "border-destructive/30 bg-destructive/10 text-destructive",
  success: "border-success/30 bg-success/10 text-success",
};

const icons: Record<Variant, typeof AlertCircle> = {
  destructive: AlertCircle,
  success: CheckCircle2,
};

export interface AlertProps extends HTMLAttributes<HTMLDivElement> {
  variant: Variant;
}

export function Alert({ className, variant, children, ...props }: AlertProps) {
  const Icon = icons[variant];
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-2 rounded-md border px-3 py-2.5 text-sm",
        variantClasses[variant],
        className
      )}
      {...props}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}
