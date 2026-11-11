/** Present value of `count` equal monthly payments at monthly rate `rate` (0.02 = 2%). */
export function presentValue(payment: number, count: number, rate: number) {
  if (rate === 0) return payment * count
  return (payment * (1 - Math.pow(1 + rate, -count))) / rate
}

/**
 * Monthly rate hidden in an installment offer: the rate at which the installments are worth
 * the cash price today (internal rate of return), found with Newton-Raphson.
 */
export function hiddenMonthlyRate(cashPrice: number, payment: number, count: number) {
  if (cashPrice <= 0 || payment <= 0 || count < 1 || payment * count <= cashPrice) return 0
  let rate = 0.01
  for (let step = 0; step < 100; step++) {
    const growth = Math.pow(1 + rate, -count)
    const value = (payment * (1 - growth)) / rate - cashPrice
    const slope =
      (payment * (count * Math.pow(1 + rate, -count - 1) * rate - (1 - growth))) / (rate * rate)
    const next = rate - value / slope
    if (!Number.isFinite(next) || next <= 0) rate = rate / 2
    else if (Math.abs(next - rate) < 1e-10) return next
    else rate = next
  }
  return rate
}

/** Monthly rate compounded over a year. */
export const yearlyRate = (monthly: number) => Math.pow(1 + monthly, 12) - 1

export type CashOrInstallments = {
  monthlyRate: number
  yearlyRate: number
  savings: number
}

/** Compares paying the cash price now with the installments; savings is what paying now saves. */
export function cashOrInstallments(
  cashPrice: number,
  payment: number,
  count: number,
): CashOrInstallments {
  const monthly = hiddenMonthlyRate(cashPrice, payment, count)
  return {
    monthlyRate: monthly,
    yearlyRate: yearlyRate(monthly),
    savings: Math.max(0, payment * count - cashPrice),
  }
}
