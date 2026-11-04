const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** Keeps the non-breaking space from Intl so "R$" never wraps away from the number. */
export function formatBRL(value: number): string {
  return brl.format(value)
}

export function formatPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`
}
