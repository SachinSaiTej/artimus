import type { HTMLAttributes } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

/**
 * Minimal shadcn/ui-style Badge primitive. Hand-authored in the shadcn idiom
 * (cva + cn) rather than pulled via the CLI so the build stays deterministic;
 * real shadcn components drop into components/ui/ alongside this unchanged.
 */
const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium leading-none',
  {
    variants: {
      variant: {
        default:
          'border-[var(--color-line)] bg-[var(--color-elevated)] text-[var(--color-muted)]',
        accent:
          'border-transparent bg-[var(--color-accent-muted)] text-[var(--color-foreground)]',
        outline: 'border-[var(--color-line-strong)] text-[var(--color-muted)]',
      },
    },
    defaultVariants: { variant: 'default' },
  },
)

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}
