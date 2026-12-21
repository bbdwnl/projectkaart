import { describe, expect, it } from 'vitest'
import { actieNummers, actiepunten, houdersVan, pastActie } from '~/lib/actiepunten'
import type { Actie } from '~/lib/types'

const nu = new Date(2026, 11, 1)
const actie = (id: string, extra: Partial<Actie> = {}): Actie => ({
  id, project_id: 'p1', tekst: `Actie ${id}`, notitie: null, actiehouder: 'Carlo', deadline: null, gereed: false, gereed_door: null, gereed_op: null,
  aangemaakt_door: 'Michiel', aangemaakt_op: '2026-11-01T09:00:00Z', ...extra,
})
const projecten = [{ id: 'p1', naam: 'Rijswijk', slug: 'rijswijk' }, { id: 'p2', naam: 'Apeldoorn', slug: 'apeldoorn' }]

describe('actiepunten', () => {
  it('nummert per project in volgorde van aanmaken, zoals op de kaart', () => {
    const n = actieNummers([
      actie('b', { aangemaakt_op: '2026-11-02T09:00:00Z' }), actie('a'), actie('c', { project_id: 'p2' }),
    ])
    expect(Object.fromEntries(n)).toEqual({ a: 1, b: 2, c: 1 })
  })

  it('zet het dringendste bovenaan: te laat, dan de eerstvolgende deadline, dan zonder deadline, dan gereed', () => {
    const lijst = actiepunten([
      actie('zonder'),
      actie('later', { deadline: '2026-12-20' }),
      actie('laat', { deadline: '2026-11-20', project_id: 'p2' }),
      actie('heel-laat', { deadline: '2026-11-10' }),
      actie('binnenkort', { deadline: '2026-12-03' }),
      actie('klaar', { gereed: true, gereed_op: '2026-11-25T10:00:00Z' }),
      actie('leeg', { tekst: '  ' }),
      actie('weg', { project_id: 'p9' }),
    ], projecten, nu)
    expect(lijst.map(x => x.a.id)).toEqual(['heel-laat', 'laat', 'binnenkort', 'later', 'zonder', 'klaar'])
    expect(lijst.map(x => x.stand)).toEqual(['telaat', 'telaat', 'open', 'open', 'open', 'gereed'])
    expect(lijst[1]!.p.naam).toBe('Apeldoorn')
  })

  it('filtert op open (te laat telt mee), gereed of alles, en op actiehouder', () => {
    const lijst = actiepunten([
      actie('a', { deadline: '2026-11-10' }), actie('b', { actiehouder: null }), actie('c', { gereed: true, actiehouder: 'Benno' }),
    ], projecten, nu)
    const ids = (f: 'open' | 'gereed' | 'alles', h: string) => lijst.filter(x => pastActie(x, f, h)).map(x => x.a.id)
    expect(ids('open', 'alle')).toEqual(['a', 'b'])
    expect(ids('gereed', 'alle')).toEqual(['c'])
    expect(ids('alles', 'Carlo')).toEqual(['a'])
    expect(ids('open', 'geen')).toEqual(['b'])
    expect(houdersVan(lijst)).toEqual(['Benno', 'Carlo'])
  })
})
