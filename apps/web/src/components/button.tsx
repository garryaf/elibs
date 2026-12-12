import { forwardRef } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  icon?: React.ReactNode;
}

// Neo-brutalism "press": hover shifts 2px toward the shadow, active sits flat.
const press =
  "border-2 border-border shadow-sm hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-xs active:translate-x-1 active:translate-y-1 active:shadow-none disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-none";

const variantStyles: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary: `${press} bg-brand text-brand-foreground hover:bg-brand-dark`,
  secondary: `${press} bg-brand/10 text-brand hover:bg-brand/20 dark:bg-brand/10`,
  outline: `${press} bg-card text-foreground hover:bg-muted`,
  danger: `${press} bg-red-600 text-white hover:bg-red-700 dark:bg-red-700 dark:hover:bg-red-800`,
  ghost:
    "border-2 border-transparent text-slate-600 hover:border-border hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100",
};

const sizeStyles: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-lg",
  lg: "h-12 px-6 text-base gap-2.5 rounded-lg",
};

/**
 * Application-level Button component with eLIS design system styling.
 * Supports loading state, icons, and multiple variants/sizes.
 * @deprecated Use Button from "@/components/ui/button"; this copy has no importers.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      loading = false,
      icon,
      disabled,
      children,
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          "inline-flex shrink-0 items-center justify-center font-semibold transition-[color,background-color,border-color,box-shadow,translate,opacity] duration-150 disabled:opacity-50 disabled:cursor-not-allowed",
          variantStyles[variant],
          sizeStyles[size],
          className
        )}
        {...props}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : icon ? (
          <span className="[&_svg]:h-4 [&_svg]:w-4">{icon}</span>
        ) : null}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
