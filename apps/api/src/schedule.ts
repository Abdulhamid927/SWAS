/* ------------------------------------------------------------------
   Which bins were due on which days, and whether they were collected.
   A bin is due on a day if its household's collection days include
   that weekday (each household has its own days). It counts as:
   - collected: scanned that day (verified or GPS unverified)
   - missed:    not scanned, and the day is over
   - pending:   not scanned yet, today
   Worked out when asked, so it is always up to date and needs no
   end-of-day job.
------------------------------------------------------------------- */
import type { Db } from './db'
import { datesBetween, localDate, startOfLocal, weekday } from './lib'

export interface DueRow {
  date: string
  bin_id: string
  bin_code: string
  property_id: string
  address: string
  area_name: string | null
  /** Whose round the household is on now */
  collector_id: string | null
  status: 'collected' | 'missed' | 'pending'
}

/** `opts.propertyId` limits the answer to one household (the residents' app); without it, everything is returned as before */
export async function dueBetween(db: Db, from: string, to: string, opts: { propertyId?: string } = {}): Promise<DueRow[]> {
  const today = localDate(Date.now())
  const end = to > today ? today : to
  if (from > end) return []
  const bins = (
    await db.query<{ id: string; code: string; property_id: string; address: string; area_name: string | null; collector_id: string | null; days: number[]; created_at: string; retired_at: string | null }>(
      `select b.id, b.code, b.property_id, p.address, a.name as area_name, p.collector_id, p.collection_days as days, b.created_at, b.retired_at
         from bins b join properties p on p.id = b.property_id left join areas a on a.id = p.area_id
        where p.removed_at is null and ($1::uuid is null or p.id = $1::uuid)`,
      [opts.propertyId ?? null],
    )
  ).rows
  const scans = (
    await db.query<{ bin_id: string; scanned_at: string }>(
      `select s.bin_id, s.scanned_at from scans s
         where s.result <> 'not_collected' and s.scanned_at >= $1 and s.scanned_at < $2
           and ($3::uuid is null or s.bin_id in (select id from bins where property_id = $3::uuid))`,
      [startOfLocal(from), new Date(startOfLocal(end).getTime() + 24 * 3600_000), opts.propertyId ?? null],
    )
  ).rows
  const done = new Set(scans.map((s) => `${s.bin_id}|${localDate(s.scanned_at)}`))
  const out: DueRow[] = []
  for (const date of datesBetween(from, end)) {
    const wd = weekday(date)
    for (const b of bins) {
      // Only from the day the bin was registered, and not after it was retired
      if (localDate(b.created_at) > date) continue
      if (b.retired_at && localDate(b.retired_at) <= date) continue
      if (!(b.days ?? []).includes(wd)) continue
      const collected = done.has(`${b.id}|${date}`)
      out.push({ date, bin_id: b.id, bin_code: b.code, property_id: b.property_id, address: b.address, area_name: b.area_name, collector_id: b.collector_id, status: collected ? 'collected' : date < today ? 'missed' : 'pending' })
    }
  }
  return out
}
