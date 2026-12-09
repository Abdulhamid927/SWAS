/* Making a household with its bins and labels. Used by "Add household" on the dashboard
   and by the office approving a resident's self sign-up. */
import { BadRequestException, ConflictException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { AdminUser } from './auth'
import type { Queryable } from './db'
import { addEvent } from './events'
import { LabelChoice, makeLabel } from './labels'
import { distanceM, inPolygon, type LatLng } from './lib'
import { LOCK_ACCURACY_M } from './sync'

export const NewBin = z.object({ wasteType: z.enum(['General', 'Recyclable', 'Organic']), size: z.enum(['120 L', '240 L', '1,100 L']), qrCode: LabelChoice.nullable().optional() })
/** A household (an owner; everyone there shares its bins) or a resident (one person on a big estate, own bins) */
export const Kind = z.enum(['household', 'resident'])
export type PlaceKind = z.infer<typeof Kind>
/** A resident's house or flat on their estate, e.g. "Block C, Flat 4" */
export const Unit = z.string().trim().min(1).max(60)
export const UNIT_NEEDED = 'Add the house or flat on the estate'
/** Kind and unit, checked together: a resident needs their house or flat, a household never keeps one */
export function kindAndUnit(b: { kind?: PlaceKind; unit?: string }, ctx: z.RefinementCtx) {
  if (b.kind === 'resident' && !b.unit) ctx.addIssue({ code: 'custom', path: ['unit'], message: UNIT_NEEDED })
}
export const placeUnit = (b: { kind?: PlaceKind; unit?: string }) => (b.kind === 'resident' ? b.unit! : null)

export const NewHousehold = z.object({
  kind: Kind.optional(),
  unit: Unit.optional(),
  address: z.string().trim().min(3).max(200),
  district: z.string().trim().max(100).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  // Set only when the pin came from the phone's location at the house: a good fix fixes the bins there at once
  accuracy: z.number().min(0).max(5000).optional(),
  days: z.array(z.number().int().min(0).max(6)).max(7),
  collectorId: z.string().uuid().nullable().optional(),
  accessNote: z.string().trim().max(200).optional(),
  // Name and phone only with the resident's agreement, as in the collector app
  // An email gives the household a resident account at once (the team vouches for them)
  residentEmail: z.string().trim().toLowerCase().email().max(200).optional(),
  resident: z.object({ fullName: z.string().trim().min(2).max(100), phone: z.string().trim().min(7).max(20), consent: z.literal(true) }).optional(),
  bins: z.array(NewBin).max(6),
}).superRefine(kindAndUnit)
export type NewHouseholdBody = z.infer<typeof NewHousehold>

/** The registered place a new one sits on top of (within the duplicate radius), if any: the office checks those.
    Residents share an estate's address on purpose, so a new resident is never flagged, and nothing is flagged against a resident. */
export async function nearbyPlace(q: Queryable, lat: number, lng: number, radiusM: number, kind: PlaceKind = 'household') {
  if (kind === 'resident') return undefined
  const rows = (await q.query<{ id: string; lat: number; lng: number }>(`select id, lat, lng from properties where removed_at is null and kind = 'household' and abs(lat - $1) < 0.001 and abs(lng - $2) < 0.001`, [lat, lng])).rows
  return rows.find((o) => distanceM([o.lat, o.lng], [lat, lng]) <= radiusM)
}

/** Every other live place within the radius: on a big estate, the residents and households sharing its address */
export async function sameAddress(q: Queryable, id: string, lat: number, lng: number, radiusM: number) {
  const rows = (
    await q.query<{ id: string; kind: PlaceKind; unit: string | null; address: string; lat: number; lng: number }>(
      `select id, kind, unit, address, lat, lng from properties where removed_at is null and id <> $3 and abs(lat - $1) < 0.001 and abs(lng - $2) < 0.001`,
      [lat, lng, id],
    )
  ).rows
  return rows.filter((o) => distanceM([o.lat, o.lng], [lat, lng]) <= radiusM).map(({ id, kind, unit, address }) => ({ id, kind, unit, address }))
}

/** A collector who can be given a round: approved and switched on */
export async function workingCollector(q: Queryable, id: string) {
  const c = (await q.query<{ name: string; active: boolean; status: string }>('select name, active, status from collectors where id = $1', [id])).rows[0]
  if (!c) throw new BadRequestException('That collector doesn’t exist.')
  if (!c.active || c.status !== 'approved') throw new BadRequestException(`${c.name} is switched off or not approved, so they can’t be given a round.`)
  return c
}

/** A label that can go on a bin: one of ours, not on another bin, not retired */
export async function freeLabel(q: Queryable, code: string) {
  const l = (await q.query<{ state: string }>('select state from qr_codes where code = $1', [code])).rows[0]
  if (!l) throw new BadRequestException(`${code} isn’t one of our labels. Make labels on the QR codes page first.`)
  if (l.state === 'linked') throw new BadRequestException(`${code} is already on another bin.`)
  if (l.state === 'retired') throw new BadRequestException(`${code} was retired and can’t be used again.`)
}

/** Add a household with its bins and their labels, inside the caller's transaction.
    The bins sit at the household's map pin until a collector's first scan at the bin sets their exact spot. */
export async function createHousehold(q: Queryable, by: AdminUser, b: NewHouseholdBody, duplicateRadiusM: number) {
  const codes = b.bins.map((x) => x.qrCode).filter((c): c is string => !!c && c !== 'new')
  const locked = b.accuracy != null && b.accuracy <= LOCK_ACCURACY_M
  if (new Set(codes).size !== codes.length) throw new BadRequestException('Each bin needs its own label.')
  const id = randomUUID()
  if (b.collectorId) await workingCollector(q, b.collectorId)
  for (const c of codes) await freeLabel(q, c)
  const areas = (await q.query<{ id: string; polygon: LatLng[] }>('select id, polygon from areas')).rows
  const area = areas.find((a) => inPolygon([b.lat, b.lng], a.polygon))
  const kind = b.kind ?? 'household'
  const near = await nearbyPlace(q, b.lat, b.lng, duplicateRadiusM, kind)
  await q.query(
    `insert into properties (id, address, district, lat, lng, area_id, collection_days, collector_id, access_note, registered_at, possible_duplicate_of, added_by_admin, kind, unit)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), $10, $11, $12, $13)`,
    [id, b.address, b.district || null, b.lat, b.lng, area?.id ?? null, [...new Set(b.days)].sort(), b.collectorId ?? null, b.accessNote || null, near?.id ?? null, by.id, kind, placeUnit(b)],
  )
  let residentRowId: string | null = null
  if (b.resident) {
    residentRowId = randomUUID()
    await q.query('insert into residents (id, property_id, full_name, phone, consent, consent_at, consent_by_admin) values ($1, $2, $3, $4, true, now(), $5)', [residentRowId, id, b.resident.fullName, b.resident.phone, by.id])
  }
  if (b.residentEmail) await setResidentEmail(q, by, id, b.residentEmail, residentRowId)
  const bins: Awaited<ReturnType<typeof insertBin>>[] = []
  for (const x of b.bins) bins.push(await insertBin(q, id, x, b.lat, b.lng, by.id, locked))
  if (near) await addEvent(q, 'duplicate', 'Possible duplicate household', { detail: `${b.address} is within ${duplicateRadiusM} m of another registered household`, link: '/review' })
  return { id, bins, labelsMade: bins.filter((x) => x.made).map((x) => x.qrCode as string), duplicate: !!near, area: area?.id ?? null }
}

/** One new bin on a household, at the household's pin; its label (if any) becomes "on a bin".
    "new" makes a label that still has to be printed and delivered; a picked (pre-printed) label is stuck on there and then.
    locked: the pin is the phone's good location at the house, so the bin's spot is already exact. */
export async function insertBin(q: Queryable, propertyId: string, x: z.infer<typeof NewBin>, lat: number, lng: number, adminId: string, locked = false) {
  const id = randomUUID()
  const made = x.qrCode === 'new'
  const qrCode = made ? await makeLabel(q) : (x.qrCode ?? null)
  const bin = (
    await q.query<{ code: string }>(
      `insert into bins (id, property_id, waste_type, size, qr_code, lat, lng, created_at, added_by_admin, gps_locked_at) values ($1, $2, $3, $4, $5, $6, $7, now(), $8, case when $9::boolean then now() end) returning code`,
      [id, propertyId, x.wasteType, x.size, qrCode, lat, lng, adminId, locked],
    )
  ).rows[0]
  if (made) await q.query(`update qr_codes set state = 'linked', linked_at = now() where code = $1`, [qrCode])
  else if (qrCode) await q.query(`update qr_codes set state = 'linked', linked_at = now(), delivered_at = now(), placed_on = 'bin', delivered_by = $2 where code = $1`, [qrCode, adminId])
  return { id, code: bin.code, qrCode, made }
}

/** Give a household a resident account for this email, or change the email of the one it has.
    Only live accounts that aren't rejected block an email; a rejected one is closed so the email is free again.
    Changing the email keeps the same account and signs the resident out everywhere.
    Says what happened: a new account, a changed email, or nothing to change. */
export async function setResidentEmail(q: Queryable, by: AdminUser, propertyId: string, rawEmail: string, residentRowId?: string | null): Promise<{ id: string; change: 'added' | 'changed' | 'same' }> {
  const email = rawEmail.trim().toLowerCase()
  const mine = (await q.query<{ id: string; email: string }>(`select id, email from resident_accounts where property_id = $1 and closed_at is null and status <> 'rejected' for update`, [propertyId])).rows[0]
  const other = (await q.query<{ id: string; status: string }>('select id, status from resident_accounts where lower(email) = $1 and closed_at is null for update', [email])).rows[0]
  if (other && other.id !== mine?.id) {
    if (other.status !== 'rejected') throw new ConflictException('That email is already used by another household.')
    await q.query('update resident_accounts set closed_at = now() where id = $1', [other.id])
  }
  if (mine) {
    if (mine.email.toLowerCase() !== email) {
      await q.query('update resident_accounts set email = $2 where id = $1', [mine.id, email])
      await q.query(`delete from sessions where kind = 'resident' and user_id = $1`, [mine.id])
      return { id: mine.id, change: 'changed' }
    }
    return { id: mine.id, change: 'same' }
  }
  // Name and phone come from the household's resident when there is one
  const r = residentRowId
    ? (await q.query<{ id: string; full_name: string | null; phone: string | null }>('select id, full_name, phone from residents where id = $1', [residentRowId])).rows[0]
    : (await q.query<{ id: string; full_name: string | null; phone: string | null }>('select id, full_name, phone from residents where property_id = $1 and erased_at is null order by consent_at limit 1', [propertyId])).rows[0]
  const id = randomUUID()
  await q.query(
    `insert into resident_accounts (id, email, name, phone, property_id, resident_row_id, status, self_signup, created_by_admin, decided_at, decided_by)
     values ($1, $2, $3, $4, $5, $6, 'approved', false, $7, now(), $7)`,
    [id, email, r?.full_name || 'Resident', r?.phone || '', propertyId, r?.id ?? null, by.id],
  )
  return { id, change: 'added' }
}
