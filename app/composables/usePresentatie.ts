import { leesPresentatie, metVoorinstelling, voorinstellingVan, type Presentatie, type VoorinstellingId } from '~/lib/presentatie'

/** De instellingen van de presentatiemodus, per apparaat bewaard in een cookie (een jaar geldig). */
export function usePresentatie() {
  const cookie = useCookie<unknown>('projectkaart_presentatie', { maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', path: '/', default: () => null })
  const instellingen = useState<Presentatie>('presentatie', () => leesPresentatie(cookie.value))
  watch(instellingen, p => (cookie.value = JSON.parse(JSON.stringify(p))), { deep: true })
  const voorinstelling = computed(() => voorinstellingVan(instellingen.value))
  const kies = (id: VoorinstellingId) => (instellingen.value = metVoorinstelling(instellingen.value, id))
  return { instellingen, voorinstelling, kies }
}
