export function rounded(numerator: bigint, denominator: bigint): number {
  if (denominator <= 0n || numerator < 0n)
    throw new Error('Invalid calculation inputs')
  const result = Number((numerator + denominator / 2n) / denominator)
  if (!Number.isSafeInteger(result))
    throw new Error('Value exceeds supported precision')
  return result
}
export function decimal(value: unknown, digits: number): number {
  const input = String(value ?? '').trim() || '0'
  if (!new RegExp('^\\d{1,11}(\\.\\d{1,' + digits + '})?$').test(input))
    throw new Error(
      'Enter a non-negative number with at most ' + digits + ' decimal places',
    )
  const [whole, fraction = ''] = input.split('.')
  const result = Number(whole + fraction.padEnd(digits, '0'))
  if (!Number.isSafeInteger(result))
    throw new Error('Value exceeds supported precision')
  return result
}
export function fineWeight(
  gross: number,
  stone: number,
  deduction: number,
  purity: number,
) {
  if (
    stone + deduction >= gross ||
    !Number.isInteger(purity) ||
    purity < 1 ||
    purity > 1000
  )
    throw new Error('Check gross weight, deductions and purity')
  const fine = rounded(
    BigInt(gross - stone - deduction) * BigInt(purity),
    1000n,
  )
  if (!fine) throw new Error('Fine metal weight must be positive')
  return fine
}
export const proportion = (a: number, b: number, c: number) =>
  rounded(BigInt(a) * BigInt(b), BigInt(c))
export const weightedCost = (cost: number, fine: number, issue: number) => {
  if (issue <= 0 || issue > fine) throw new Error('Insufficient metal stock')
  return proportion(cost, issue, fine)
}
export function gst(taxable: number, basisPoints: number, interstate: boolean) {
  const total = proportion(taxable, basisPoints, 10000)
  const central = Math.floor(total / 2)
  return interstate
    ? { cgst: 0, sgst: 0, igst: total, total }
    : { cgst: central, sgst: total - central, igst: 0, total }
}
