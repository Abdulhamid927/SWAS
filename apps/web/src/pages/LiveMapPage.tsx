import { useSearchParams } from 'react-router'
import { LiveMap, type MapSel } from '../components/LiveMap'

/* Map view: the live map for all of Abuja, filling the screen.
   Opens on the selection passed in the address (?lga=&zone=&area=).
   The Full screen button hides the sidebar and top bar too. */
export function LiveMapPage() {
  const [params] = useSearchParams()
  const initial: MapSel = { lga: params.get('lga') ?? 'all', zone: params.get('zone') ?? 'all', area: params.get('area') ?? 'all' }
  return (
    <div className="h-[calc(100dvh-112px)] min-h-[560px]">
      <h1 className="sr-only">Map view</h1>
      <LiveMap full initial={initial} />
    </div>
  )
}
