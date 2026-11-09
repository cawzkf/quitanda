export type Boleto = { barcode: string; amount: number | null; dueDate: string | null }

const DAY = 86_400_000

function mod10(digits: string) {
  let sum = 0
  for (let index = 0; index < digits.length; index++) {
    const product = Number(digits[digits.length - 1 - index]) * (index % 2 === 0 ? 2 : 1)
    sum += product > 9 ? product - 9 : product
  }
  return (10 - (sum % 10)) % 10
}

function weighted11(digits: string) {
  let sum = 0
  for (let index = 0; index < digits.length; index++)
    sum += Number(digits[digits.length - 1 - index]) * (2 + (index % 8))
  return sum % 11
}

/** Bank barcode DV: 0, 10 and 11 become 1. */
const bankDv = (digits: string) => {
  const dv = 11 - weighted11(digits)
  return dv === 0 || dv >= 10 ? 1 : dv
}

/** Utility (convênio) DV for modulo 11: remainders 0 and 1 become 0. */
const utilityDv11 = (digits: string) => {
  const remainder = weighted11(digits)
  return remainder <= 1 ? 0 : 11 - remainder
}

/**
 * The due factor counts days from 1997-10-07 and restarted at 1000 on 2025-02-22;
 * the candidate closest to today wins.
 */
function dueFromFactor(factor: number, today: string) {
  if (!factor) return null
  const now = Date.parse(`${today}T12:00:00Z`)
  const candidates = [Date.parse('1997-10-07T12:00:00Z') + factor * DAY]
  if (factor >= 1000) candidates.push(Date.parse('2025-02-22T12:00:00Z') + (factor - 1000) * DAY)
  const best = candidates.sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0]
  return new Date(best).toISOString().slice(0, 10)
}

function bank(barcode: string, today: string): Boleto | null {
  if (Number(barcode[4]) !== bankDv(barcode.slice(0, 4) + barcode.slice(5))) return null
  const amount = Number(barcode.slice(9, 19))
  return {
    barcode,
    amount: amount || null,
    dueDate: dueFromFactor(Number(barcode.slice(5, 9)), today),
  }
}

function utility(barcode: string): Boleto | null {
  const reference = barcode[2]
  if (!'6789'.includes(reference)) return null
  const dv = '67'.includes(reference) ? mod10 : utilityDv11
  if (Number(barcode[3]) !== dv(barcode.slice(0, 3) + barcode.slice(4))) return null
  const amount = '68'.includes(reference) ? Number(barcode.slice(4, 15)) : 0
  return { barcode, amount: amount || null, dueDate: null }
}

/** Reads a typed line (47 bank / 48 utility digits) or a raw 44-digit barcode; null when invalid. */
export function parseBoleto(input: string, today: string): Boleto | null {
  const digits = input.replace(/\D/g, '')
  if (digits.length === 44) return digits[0] === '8' ? utility(digits) : bank(digits, today)
  if (digits.length === 47) {
    const fields = [digits.slice(0, 10), digits.slice(10, 21), digits.slice(21, 32)]
    if (fields.some((field) => mod10(field.slice(0, -1)) !== Number(field.at(-1)))) return null
    const barcode =
      digits.slice(0, 4) +
      digits[32] +
      digits.slice(33, 47) +
      digits.slice(4, 9) +
      digits.slice(10, 20) +
      digits.slice(21, 31)
    return bank(barcode, today)
  }
  if (digits.length === 48 && digits[0] === '8') {
    const blocks = [0, 12, 24, 36].map((start) => digits.slice(start, start + 12))
    const dv = '67'.includes(digits[2]) ? mod10 : utilityDv11
    if (blocks.some((block) => dv(block.slice(0, 11)) !== Number(block[11]))) return null
    return utility(blocks.map((block) => block.slice(0, 11)).join(''))
  }
  return null
}

/** Finds the first valid boleto line inside free text, such as a PDF page. */
export function findBoleto(text: string, today: string): Boleto | null {
  const runs = [...text.matchAll(/\d[\d.\-\s]{42,70}\d/g)].map((match) =>
    match[0].replace(/\D/g, ''),
  )
  for (const length of [48, 47, 44])
    for (const digits of runs)
      for (let start = 0; start + length <= digits.length; start++) {
        const found = parseBoleto(digits.slice(start, start + length), today)
        if (found) return found
      }
  return null
}
