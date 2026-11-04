import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components'

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost'

const base =
  'inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-focus data-[disabled]:opacity-40 cursor-default'

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-green text-on-brand data-[hovered]:bg-green-hover data-[pressed]:bg-green-pressed',
  secondary:
    'bg-card text-ink border border-line data-[hovered]:bg-hover data-[pressed]:bg-pressed',
  danger: 'bg-danger text-on-brand data-[hovered]:bg-danger-hover data-[pressed]:bg-danger-hover',
  ghost: 'text-ink-green px-0 data-[hovered]:underline data-[pressed]:opacity-80',
}

type Props = AriaButtonProps & { variant?: ButtonVariant; className?: string }

export function Button({ variant = 'secondary', className = '', ...props }: Props) {
  return <AriaButton {...props} className={`${base} ${variants[variant]} ${className}`} />
}
