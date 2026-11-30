import { describe, expect, it } from 'vitest'
import { localDayFormatter, localDayWindow } from '../server/utils/days'

describe('localDayFormatter', () => {
  // 00:30 in Sofia (UTC+2) on 29 November is still 28 November in UTC.
  const justAfterMidnightInSofia = Date.parse('2026-11-28T22:30:00Z')

  it('cuts days at the given zone\'s midnight', () => {
    expect(localDayFormatter('Europe/Sofia')(justAfterMidnightInSofia)).toBe('2026-11-29')
    expect(localDayFormatter('UTC')(justAfterMidnightInSofia)).toBe('2026-11-28')
  })

  it('falls back to UTC for an unknown zone', () => {
    expect(localDayFormatter('Bad/Zone')(justAfterMidnightInSofia)).toBe('2026-11-28')
  })

  it('reads a window that contains the whole local day', () => {
    const [from, to] = localDayWindow('2026-11-29')
    expect(from).toBeLessThanOrEqual(justAfterMidnightInSofia)
    expect(to).toBeGreaterThan(Date.parse('2026-11-29T23:59:59+14:00'))
  })
})
