import { describe, expect, it } from 'vitest'
import { apparaat, browserNaam, paginaVan, pastFeedback } from '~/lib/feedback'
import type { Feedback } from '~/lib/types'

const f = (extra: Partial<Feedback> = {}): Feedback => ({
  id: 'f1', tekst: 'De knop staat te laag', pad: '/projecten/rijswijk?weergave=planning', plek_x: 120, plek_y: 640, element: 'button.knop "Opslaan"',
  scherm_breedte: 1920, scherm_hoogte: 1080, browser: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  afgehandeld: false, door: 'Michiel', op: '2026-12-01T09:00:00Z', ...extra,
})

describe('feedback onder Instellingen', () => {
  it('filtert op open, afgehandeld of alles', () => {
    const lijst = [f(), f({ id: 'f2', afgehandeld: true })]
    expect(lijst.filter(x => pastFeedback(x, 'open')).map(x => x.id)).toEqual(['f1'])
    expect(lijst.filter(x => pastFeedback(x, 'afgehandeld')).map(x => x.id)).toEqual(['f2'])
    expect(lijst.filter(x => pastFeedback(x, 'alles')).length).toBe(2)
  })
  it('herkent de browser en het apparaat, en zegt het in gewone woorden', () => {
    expect(browserNaam(f().browser)).toBe('Chrome op Windows')
    expect(browserNaam('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0')).toBe('Edge op Windows')
    expect(browserNaam('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')).toBe('Safari op iPhone')
    expect(browserNaam('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15')).toBe('Safari op Mac')
    expect(browserNaam('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36')).toBe('Chrome op Android')
    expect(browserNaam('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0')).toBe('Firefox op Windows')
    expect(browserNaam('iets onbekends')).toBe('')
    expect(browserNaam(null)).toBe('')
    expect(apparaat(f())).toBe('1920 × 1080 · Chrome op Windows')
    expect(apparaat(f({ browser: 'iets onbekends' }))).toBe('1920 × 1080')
  })
  it('geeft een veilige link naar de pagina waar de feedback over gaat', () => {
    expect(paginaVan(f())).toBe('/projecten/rijswijk?weergave=planning')
    expect(paginaVan(f({ pad: 'https://elders.example/x' }))).toBe('/')
    expect(paginaVan(f({ pad: '//elders.example/x' }))).toBe('/')
  })
})
