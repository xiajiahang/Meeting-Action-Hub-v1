import { Slot } from '@radix-ui/react-slot'
import type { ComponentProps } from 'react'

export function Button({asChild, variant = 'outline', className = '', ...props}: ComponentProps<'button'> & {asChild?: boolean; variant?: 'outline' | 'primary' | 'ghost'}) {
  const Component = asChild ? Slot : 'button'
  return <Component className={`button button-${variant} ${className}`} {...props}/>
}

export function Badge({children, tone = 'neutral'}: {children: React.ReactNode; tone?: string}) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}
