import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

// One filled style: solid Gulf Blue (`default`). Flat — no shadow, gradient, glow or blur.
// Hover feedback is colour only; the press (active) scale stays.
// Outline and ghost hover on the neutral `muted` surface and keep the page's text colour.
// `accent` is the brand orange now, which is never a hover surface and never a button fill, so the
// old `accent`, `premium` and `glass` variant names are kept (callers use them) and map to the
// solid styles below.
const filled = "bg-primary text-primary-foreground hover:bg-primary-dark"
const outlined =
  "border border-foreground/15 bg-card text-foreground hover:bg-muted hover:text-foreground hover:border-foreground/25"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium ring-offset-background transition-colors duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 active:scale-[0.97] touch-manipulation",
  {
    variants: {
      variant: {
        default: filled,
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline: outlined,
        // Quiet tonal button: a neutral surface, not a second filled colour.
        secondary:
          "bg-muted text-foreground hover:bg-foreground/10",
        ghost: "text-foreground hover:bg-muted hover:text-foreground",
        link: "text-primary-text underline-offset-4 hover:underline",
        premium: filled,
        accent: filled,
        success: "bg-success text-success-foreground hover:bg-success/90",
        warning: "bg-warning text-warning-foreground hover:bg-warning/90",
        glass: outlined,
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-11 rounded-lg px-8",
        icon: "h-10 w-10",
        xl: "h-12 rounded-xl px-10 text-base",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
