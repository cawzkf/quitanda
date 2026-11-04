export type BadgeTone = 'green' | 'orange' | 'danger'

const tones: Record<BadgeTone, string> = {
  green: 'bg-green-soft text-ink-green',
  orange: 'bg-orange-soft text-ink-orange',
  danger: 'bg-danger-soft text-ink-danger',
}

export function Badge({ tone, children }: { tone: BadgeTone; children: string }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${tones[tone]}`}>
      {children}
    </span>
  )
}
