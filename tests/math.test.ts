import { describe, expect, it } from 'vitest'
import {
  decimal,
  fineWeight,
  gst,
  proportion,
  weightedCost,
} from '../worker/math'
import { validateLedger } from '../worker/engine'

describe('fixed-precision accounting', () => {
  it('weighs only net metal at the selected fineness', () => {
    expect(fineWeight(10501, 301, 200, 916)).toBe(9160)
    expect(fineWeight(1000, 0, 0, 999)).toBe(999)
    expect(fineWeight(1000, 0, 0, 1000)).toBe(1000)
    expect(() => fineWeight(1000, 900, 100, 916)).toThrow()
  })
  it('preserves paise and milligrams and rejects excess decimals', () => {
    expect(decimal('0.10', 2) + decimal('0.20', 2)).toBe(30)
    expect(decimal('12.003', 3)).toBe(12003)
    expect(() => decimal('1.005', 2)).toThrow()
    expect(() => decimal('1e3', 2)).toThrow()
    expect(proportion(9999, 864228, 1000)).toBe(8641416)
  })
  it('allocates GST with exact paise reconciliation', () => {
    expect(gst(100012, 300, false)).toEqual({
      cgst: 1500,
      sgst: 1500,
      igst: 0,
      total: 3000,
    })
    expect(gst(100017, 300, false)).toEqual({
      cgst: 1500,
      sgst: 1501,
      igst: 0,
      total: 3001,
    })
    expect(gst(100017, 300, true)).toEqual({
      cgst: 0,
      sgst: 0,
      igst: 3001,
      total: 3001,
    })
  })
  it('preserves weighted-average acquisition cost and rejects overselling', () => {
    expect(weightedCost(50_000, 2500, 375)).toBe(7500)
    expect(weightedCost(50_000, 2500, 2500)).toBe(50000)
    expect(() => weightedCost(100, 10, 11)).toThrow('Insufficient')
  })
  it('checks each metal independently', () => {
    expect(() =>
      validateLedger([{ account: 'cash', amount: 10, party: null }], []),
    ).toThrow('Unbalanced')
    expect(() =>
      validateLedger(
        [],
        [
          { metal: 'Gold', account: 'raw', fine: 5, party: null },
          { metal: 'Silver', account: 'raw', fine: -5, party: null },
        ],
      ),
    ).toThrow('Unbalanced')
  })
})
