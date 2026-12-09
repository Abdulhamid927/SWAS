/* Units under a household: the flats, units or houses on one owner's compound or small estate.
   Each has a label ("Flat A") and the name of the person living there, saved only with the owner's consent tick.
   Units have no sign-in, bins or pickups of their own: everyone there shares the household's bins.
   Residents on big estates (properties.kind = 'resident') have no units. */
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Queryable } from './db'

export const NewUnit = z.object({
  label: z.string().trim().min(1, 'Add the flat or unit, e.g. Flat A').max(40),
  fullName: z.string().trim().min(2, 'Add the name of the person living there').max(100),
  consent: z.literal(true, { message: 'Tick that this person agreed to be listed on SWAS' }),
})
export const EditUnit = NewUnit.omit({ consent: true }).partial()
export const UNITS_FOR_HOUSEHOLDS = 'Units are for households.'

export interface UnitRow {
  id: string
  label: string
  full_name: string | null
  erased: boolean
  created_at: string
}

/** The household's live units, in natural order: Flat 2 before Flat 10 */
export async function listUnits(q: Queryable, propertyId: string): Promise<UnitRow[]> {
  const rows = (
    await q.query<UnitRow>(
      `select id, label, full_name, erased_at is not null as erased, created_at from units where property_id = $1 and removed_at is null`,
      [propertyId],
    )
  ).rows
  return rows.sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true, sensitivity: 'base' }))
}

/** Refuses a place that is a resident (or gone); returns its address for audit summaries */
export async function householdForUnits(q: Queryable, propertyId: string) {
  const p = (await q.query<{ kind: string; address: string }>('select kind, address from properties where id = $1 and removed_at is null', [propertyId])).rows[0]
  if (!p) throw new NotFoundException('Household not found.')
  if (p.kind !== 'household') throw new ForbiddenException(UNITS_FOR_HOUSEHOLDS)
  return p
}

/** The unique index on (household, lower-cased label) turns into a plain message */
const taken = (label: string) => new ConflictException(`This household already has a unit called ${label.trim()}.`)
async function guard<T>(label: string | undefined, run: () => Promise<T>) {
  try {
    return await run()
  } catch (e: any) {
    if (e?.code === '23505' && label !== undefined) throw taken(label)
    throw e
  }
}

export async function addUnit(q: Queryable, propertyId: string, b: z.infer<typeof NewUnit>, by: { resident?: string; admin?: string }) {
  const id = randomUUID()
  await guard(b.label, () =>
    q.query(`insert into units (id, property_id, label, full_name, consent_at, added_by_resident, added_by_admin) values ($1, $2, $3, $4, now(), $5, $6)`, [
      id,
      propertyId,
      b.label,
      b.fullName,
      by.resident ?? null,
      by.admin ?? null,
    ]),
  )
  return { id }
}

/** A live unit; with propertyId, only one on that household (another household's unit is "not found") */
export async function findUnit(q: Queryable, id: string, propertyId?: string) {
  const u = (
    await q.query<{ id: string; property_id: string; label: string; erased_at: string | null }>(
      'select id, property_id, label, erased_at from units where id = $1 and removed_at is null',
      [id],
    )
  ).rows[0]
  if (!u || (propertyId && u.property_id !== propertyId)) throw new NotFoundException('Unit not found.')
  return u
}

export async function editUnit(q: Queryable, id: string, b: z.infer<typeof EditUnit>) {
  await guard(b.label, () =>
    q.query(
      `update units set label = coalesce($2, label), full_name = case when $3::text is null then full_name else $3 end,
              erased_at = case when $3::text is null then erased_at end, erased_by = case when $3::text is null then erased_by end, updated_at = now()
        where id = $1`,
      [id, b.label ?? null, b.fullName ?? null],
    ),
  )
}

export async function removeUnit(q: Queryable, id: string) {
  await q.query('update units set removed_at = now(), updated_at = now() where id = $1', [id])
}

/** The name goes (the person asked); the label stays so the owner still sees the flat */
export async function eraseUnit(q: Queryable, id: string, adminId: string) {
  const r = await q.query(`update units set full_name = null, erased_at = now(), erased_by = $2, updated_at = now() where id = $1 and erased_at is null and removed_at is null returning id`, [id, adminId])
  if (!r.rows.length) throw new NotFoundException('Unit not found, or its name is already erased.')
}
