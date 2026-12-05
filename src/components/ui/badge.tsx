import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
        // A quiet neutral: a muted surface with the page's text colour. It was a mid-grey slab with
        // white text, so a zero count or a "Normal" priority outweighed the tinted alerts beside it.
        // It is still not a status colour: use success / warning / neutral / destructive for a state.
        secondary:
          "border-transparent bg-muted text-foreground hover:bg-muted/80",
        // A tint like the other state badges (round 5): as the stock solid fill, "Expired" was the one
        // filled state in a list of tinted ones, and a second red beside the tinted "Critical".
        destructive: "border-transparent bg-destructive/10 text-destructive-text",
        // The attention state over a photo: the 10 % tint above is see-through, so on a dark car photo
        // its red words fell to about 2:1. An opaque page-colour ground keeps them above 4.5:1 in both
        // themes, and the red hairline keeps it reading as the attention state.
        destructiveOnPhoto: "border-destructive/40 bg-background text-destructive-text shadow-sm",
        outline: "text-foreground border-border dark:text-foreground dark:border-border",
        // Quiet state badges: good / needs attention / neutral.
        success: "border-transparent bg-success/10 text-success-text",
        warning: "border-transparent bg-warning/10 text-warning-text",
        // foreground at 70%, not muted-foreground: 12 px grey on the grey pill was 4.42:1, under the
        // 4.5:1 floor. This is about 6.5:1 in the light theme and above 7:1 in the dark one.
        neutral: "border-transparent bg-muted text-foreground/70",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
