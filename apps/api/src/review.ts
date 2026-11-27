/* ------------------------------------------------------------------
   Review queue: things that need an admin's yes or no.
   1. Corrections. A collector spots a mistake in a record that has
      already reached the server (a pickup marked wrong, a bin's size or
      waste type, a household's address) and proposes the fix from the
      phone. Nothing changes until an admin approves it. The correction
      keeps the old and new value, and for pickups the scan keeps its
      original result beside the corrected one.
   2. Possible duplicates. A household registered within a few metres of
      another. An admin decides "same place" (merge into one household)
      or "different places" (clear the warning).
------------------------------------------------------------------- */
import { ConflictException } from '@nestjs/common'
import type { Queryable } from './db'

const one = async <T = any>(q: Queryable, sql: string, params: unknown[]) => ((await q.query<T>(sql, params)).rows[0] ?? null) as T | null

export const CORRECTION_KINDS = ['scan_result', 'bin_size', 'waste_type', 'address'] as const
export type CorrectionKind = (typeof CORRECTION_KINDS)[number]

export const KIND_LABEL: Record<CorrectionKind, string> = {
  scan_result: 'Pickup result',
  bin_size: 'Bin size',
  waste_type: 'Waste type',
  address: 'Address',
}

export const SIZES = ['120 L', '240 L', '1,100 L']
export const WASTE_TYPES = ['General', 'Recyclable', 'Organic']
export const SCAN_TO = ['collected', 'not_collected']

const RESULT_WORDS: Record<string, string> = { collected: 'Collected', unverified: 'Collected, GPS unverified', not_collected: 'Couldn’t collect' }
/** A stored value in words people understand */
export const valueWords = (kind: string, v: string | null) => (v == null ? '' : kind === 'scan_result' ? (RESULT_WORDS[v] ?? v) : v)

/** The record a correction points at, as it is now (null if it's gone) */
export async function currentTarget(q: Queryable, kind: string, targetId: string) {
  if (kind === 'scan_result') {
    return one<{ value: string; property_id: string; label: string; collector_id: string; reason: string | null }>(
      q,
      `select s.result as value, s.reason, s.collector_id, b.property_id, b.code || ' on ' || to_char(s.scanned_at at time zone 'Africa/Lagos', 'DD Mon, HH24:MI') as label
         from scans s join bins b on b.id = s.bin_id where s.id = $1`,
      [targetId],
    )
  }
  if (kind === 'bin_size' || kind === 'waste_type') {
    return one<{ value: string; property_id: string; label: string }>(
      q,
      `select ${kind === 'bin_size' ? 'size' : 'waste_type'} as value, property_id, code as label from bins where id = $1 and retired_at is null`,
      [targetId],
    )
  }
  return one<{ value: string; property_id: string; label: string }>(q, 'select address as value, id as property_id, address as label from properties where id = $1 and removed_at is null', [targetId])
}

/** Apply an approved correction to the record. Throws if the record is gone. */
export async function applyCorrection(q: Queryable, c: { kind: string; target_id: string; to_value: string; note: string | null }) {
  const cur = await currentTarget(q, c.kind, c.target_id)
  if (!cur) throw new ConflictException('The record this correction is about has been removed, so it can’t be applied. Reject it instead.')
  if (c.kind === 'scan_result') {
    // Keep the scan's first result and reason beside the corrected one (every expression here reads the old row)
    await q.query(
      `update scans set original_result = coalesce(original_result, result),
                        original_reason = case when original_result is null then reason else original_reason end,
                        result = $2, reason = $3, corrected_at = now()
        where id = $1`,
      [c.target_id, c.to_value, c.to_value === 'not_collected' ? (c.note ?? 'Corrected by the collector') : null],
    )
  } else if (c.kind === 'bin_size') await q.query('update bins set size = $2 where id = $1', [c.target_id, c.to_value])
  else if (c.kind === 'waste_type') await q.query('update bins set waste_type = $2 where id = $1', [c.target_id, c.to_value])
  else await q.query('update properties set address = $2 where id = $1', [c.target_id, c.to_value])
  return cur
}

/** A household that was merged into another: follow it to the one that's kept */
export async function liveHousehold(q: Queryable, id: string) {
  let cur = id
  for (let i = 0; i < 5; i++) {
    const r = await one<{ merged_into: string | null }>(q, 'select merged_into from properties where id = $1', [cur])
    if (!r?.merged_into) return cur
    cur = r.merged_into
  }
  return cur
}
