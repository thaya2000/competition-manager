import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const button = cva(
  "press inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-[8px] text-sm font-medium disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-fg shadow-sm [@media(hover:hover)]:hover:brightness-110",
        secondary: "border border-border bg-card text-foreground shadow-sm [@media(hover:hover)]:hover:bg-primary-soft",
        ghost: "text-foreground [@media(hover:hover)]:hover:bg-primary-soft",
        danger: "bg-danger text-white shadow-sm [@media(hover:hover)]:hover:brightness-110",
        gold: "bg-accent text-white shadow-sm [@media(hover:hover)]:hover:brightness-110",
      },
      size: { sm: "h-8 px-3 pointer-coarse:h-11", md: "h-10 px-4 pointer-coarse:h-11", lg: "h-12 px-6 text-base", icon: "size-10 pointer-coarse:size-11" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof button> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild, loading, children, disabled, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp ref={ref} className={cn(button({ variant, size }), className)} disabled={disabled || loading} {...props}>
        {asChild ? children : (<>{loading && <Loader2 className="animate-spin" aria-hidden />}{children}</>)}
      </Comp>
    );
  },
);
Button.displayName = "Button";
