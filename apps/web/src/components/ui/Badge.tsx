import type { HTMLAttributes } from 'react';

export type BadgeVariant = 'default' | 'forest' | 'sage' | 'gold' | 'sale' | 'outline';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  default: 'bg-sand text-forest-deep border border-border',
  forest: 'bg-forest text-ivory border border-forest',
  sage: 'bg-sage-50 text-forest-dark border border-border',
  gold: 'bg-gold/15 text-forest-deep border border-gold/40',
  sale: 'bg-sale text-ivory border border-sale',
  outline: 'bg-transparent text-forest border border-forest',
};

export function Badge({ variant = 'default', className = '', ...props }: BadgeProps) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1 rounded-[999px] px-2.5 py-0.5 text-xs font-semibold leading-5 whitespace-nowrap',
        VARIANT_CLASSES[variant],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    />
  );
}
