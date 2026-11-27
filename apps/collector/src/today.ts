/* Today's pickups for the Activity tab: the ones on this phone plus the ones the server already has.
   Signing out clears the phone, so without the server's list a collector who signs back in
   would see "nothing recorded" even though their work is safe on the server. */
import type { PickupRecord, ServerScan } from './store'

export function todaysPickups(a: {
  /** Pickups kept on this phone */
  records: PickupRecord[]
  /** Today's pickups the server sent (only if fetched today) */
  serverToday: ServerScan[]
  /** Today in Abuja, YYYY-MM-DD */
  today: string
  /** The Abuja date of a time */
  dayOf: (iso: string) => string
  /** Where a bin is, from today's list (null if it isn't on it any more) */
  placeOf: (binId: string) => { address: string; propertyId: string } | null
  noLabelReason: string
}): PickupRecord[] {
  const byId = new Map(a.serverToday.filter((s) => s.mine).map((s) => [s.id, s]))
  // On the phone: keep them, but take the server's verdict once it has one
  const local = a.records.filter((r) => a.dayOf(r.scannedAt) === a.today).map((r) => (byId.has(r.id) ? { ...r, serverResult: byId.get(r.id)!.result } : r))
  const onPhone = new Set(a.records.map((r) => r.id))
  // Only on the server: sent from this phone before it was cleared (or from another phone)
  const fromServer: PickupRecord[] = [...byId.values()]
    .filter((s) => !onPhone.has(s.id) && a.dayOf(s.scanned_at) === a.today)
    .map((s) => {
      const p = a.placeOf(s.bin_id)
      return {
        id: s.id,
        binId: s.bin_id,
        propertyId: p?.propertyId ?? '',
        address: p?.address ?? 'A bin no longer on your list',
        scannedAt: s.scanned_at,
        distanceM: s.distance_m ?? undefined,
        notCollectedReason: s.result === 'not_collected' ? (s.reason ?? 'Couldn’t collect') : undefined,
        noLabel: s.reason === a.noLabelReason || undefined,
        state: 'sent' as const,
        serverResult: s.result,
      }
    })
  return [...local, ...fromServer].sort((x, y) => y.scannedAt.localeCompare(x.scannedAt))
}
