import type { HTMLAttributes, ReactNode } from 'react'

type Props = HTMLAttributes<HTMLElement> & {
  as?: 'section' | 'div' | 'article'
  children: ReactNode
}

export function Card({ as: Tag = 'section', className = '', children, ...rest }: Props) {
  return (
    <Tag
      {...rest}
      className={`rounded-2xl border border-line bg-card p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] ${className}`}
    >
      {children}
    </Tag>
  )
}

export function CardHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
      {action}
    </div>
  )
}
