import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { maakVerversing } from '~/lib/verversing'

/** Een belofte die we zelf laten slagen of mislukken. */
const uitgesteld = () => {
  let klaar!: () => void
  let mis!: (e: unknown) => void
  const belofte = new Promise<void>((k, m) => { klaar = k; mis = m })
  return { belofte, klaar, mis }
}

describe('verversing (de presentatie die dagen aan staat)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())
  const opzet = (haal: () => Promise<void>, minuten: () => number = () => 30) => {
    const log: string[] = []
    const v = maakVerversing({ haal, gelukt: () => log.push('gelukt'), mislukt: () => log.push('mislukt'), minuten })
    return { v, log }
  }

  it('haalt meteen op en daarna om het ingestelde aantal minuten', async () => {
    const haal = vi.fn(async () => {})
    const { v, log } = opzet(haal)
    v.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(haal).toHaveBeenCalledTimes(1)
    expect(log).toEqual(['gelukt'])
    await vi.advanceTimersByTimeAsync(29 * 60_000)
    expect(haal).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(haal).toHaveBeenCalledTimes(2)
    v.stop()
  })

  it('probeert het na een fout over een minuut opnieuw, en daarna weer gewoon', async () => {
    let fout = true
    const haal = vi.fn(async () => { if (fout) throw new Error('geen verbinding') })
    const { v, log } = opzet(haal)
    v.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(log).toEqual(['mislukt'])
    fout = false
    await vi.advanceTimersByTimeAsync(60_000)
    expect(log).toEqual(['mislukt', 'gelukt'])
    await vi.advanceTimersByTimeAsync(29 * 60_000)
    expect(haal).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(haal).toHaveBeenCalledTimes(3)
    v.stop()
  })

  it('stopt echt: een ronde die nog liep meldt niets meer en zet geen nieuwe wekker', async () => {
    const d = uitgesteld()
    const haal = vi.fn(() => d.belofte)
    const { v, log } = opzet(haal)
    v.start()
    await vi.advanceTimersByTimeAsync(0)
    v.stop()
    d.klaar()
    await vi.advanceTimersByTimeAsync(2 * 3600_000)
    expect(haal).toHaveBeenCalledTimes(1)
    expect(log).toEqual([])
  })

  it('geeft het na een minuut op als het ophalen blijft hangen, en probeert het dan opnieuw', async () => {
    const haal = vi.fn(() => new Promise<void>(() => {}))
    const { v, log } = opzet(haal)
    v.start()
    await vi.advanceTimersByTimeAsync(59_000)
    expect(log).toEqual([])
    await vi.advanceTimersByTimeAsync(1_000)
    expect(log).toEqual(['mislukt'])
    await vi.advanceTimersByTimeAsync(60_000)
    expect(haal).toHaveBeenCalledTimes(2)
    v.stop()
  })

  it('houdt na een fout de minuut aan als het interval verandert; na succes geldt het nieuwe interval', async () => {
    let minuten = 30
    let fout = true
    const haal = vi.fn(async () => { if (fout) throw new Error('geen verbinding') })
    const { v } = opzet(haal, () => minuten)
    v.start()
    await vi.advanceTimersByTimeAsync(0)
    minuten = 60
    v.opnieuw()
    fout = false
    await vi.advanceTimersByTimeAsync(60_000)
    expect(haal).toHaveBeenCalledTimes(2) // de nieuwe poging na een minuut, niet pas na een uur
    minuten = 15
    v.opnieuw()
    await vi.advanceTimersByTimeAsync(14 * 60_000)
    expect(haal).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(haal).toHaveBeenCalledTimes(3)
    v.stop()
  })

  it('begint geen tweede ronde zolang er een loopt', async () => {
    const d = uitgesteld()
    const haal = vi.fn(() => d.belofte)
    const { v, log } = opzet(haal)
    v.start()
    v.meteen()
    v.opnieuw()
    await vi.advanceTimersByTimeAsync(0)
    expect(haal).toHaveBeenCalledTimes(1)
    d.klaar()
    await vi.advanceTimersByTimeAsync(0)
    expect(log).toEqual(['gelukt'])
    v.stop()
  })
})
