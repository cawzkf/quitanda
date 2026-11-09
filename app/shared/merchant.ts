/**
 * Stable merchant name for remembering categories: the text after the last "|" (bank prefixes such
 * as "Compra no débito|"), without installment suffix, accents, case or punctuation.
 */
export function merchantKey(description: string) {
  return (description.split('|').at(-1) ?? '')
    .replace(/\s+\d{1,2}\/\d{1,2}\s*$/, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 80)
}
