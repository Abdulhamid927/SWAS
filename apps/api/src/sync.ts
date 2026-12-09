/* ------------------------------------------------------------------
   Collector app sync: the phone sends everything it saved (online or
   offline) in one batch. Rules:
   - Every record carries an ID made on the phone. A record the server
     already has is accepted again without being stored twice, so a
     retried upload is always safe.
   - The server re-checks everything itself: consent, QR labels, and
     the distance between a scan and its bin.
   - One bad record doesn't block the rest; it's returned in "rejected"
     with a reason the app can show.
------------------------------------------------------------------- */
import { z } from 'zod'
import type { CollectorUser } from './auth'
import type { Config } from './config'
import type { Db, Queryable } from './db'
import { addEvent } from './events'
import { distanceM, inPolygon, type LatLng } from './lib'
import { CORRECTION_KINDS, KIND_LABEL, SCAN_TO, SIZES, WASTE_TYPES, currentTarget, liveHousehold, valueWords } from './review'

const When = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'must be a date and time')
const Lat = z.number().min(-90).max(90)
const Lng = z.number().min(-180).max(180)

export const SyncBody = z.object({
  appVersion: z.string().max(40).optional(),
  /** Records still waiting on the phone after this batch (shown on the dashboard) */
  pendingAfter: z.number().int().min(0).max(100000).optional(),
  properties: z
    .array(z.object({ id: z.string().uuid(), address: z.string().trim().min(3).max(200), district: z.string().trim().max(100).optional(), lat: Lat, lng: Lng, accuracy: z.number().min(0).max(5000).optional(), days: z.array(z.number().int().min(0).max(6)).max(7), accessNote: z.string().trim().max(200).optional(), registeredAt: When }))
    .max(500)
    .default([]),
  residents: z
    .array(z.object({ id: z.string().uuid(), propertyId: z.string().uuid(), fullName: z.string().trim().min(2).max(100), phone: z.string().trim().min(7).max(20), consent: z.boolean(), consentAt: When }))
    .max(500)
    .default([]),
  bins: z
    .array(z.object({ id: z.string().uuid(), propertyId: z.string().uuid(), wasteType: z.enum(['General', 'Recyclable', 'Organic']), size: z.enum(['120 L', '240 L', '1,100 L']), qrCode: z.string().regex(/^QR-\d{4,}$/), lat: Lat, lng: Lng, createdAt: When }))
    .max(500)
    .default([]),
  scans: z
    .array(
      z.object({
        id: z.string().uuid(),
        binId: z.string().uuid().optional(),
        qrCode: z.string().regex(/^QR-\d{4,}$/).optional(),
        scannedAt: When,
        lat: Lat.optional(),
        lng: Lng.optional(),
        accuracy: z.number().min(0).max(5000).optional(),
        notCollectedReason: z.string().trim().min(2).max(200).optional(),
        // Logged at the stop before the bin's label arrived: saved as unverified, never fixes the bin's spot
        noLabel: z.boolean().optional(),
      }),
    )
    .max(2000)
    .default([]),
  reports: z
    .array(z.object({ id: z.string().uuid(), kind: z.enum(['Overflow', 'Illegal dumping', 'Damaged bin', 'Missed pickup', 'Full bin', 'Wrong label']), binId: z.string().uuid().optional(), propertyId: z.string().uuid().optional(), lat: Lat.optional(), lng: Lng.optional(), note: z.string().trim().max(1000).optional(), reportedAt: When }))
    .max(500)
    .default([]),
  resolutions: z.array(z.object({ reportId: z.string().uuid(), resolution: z.string().trim().min(3).max(1000), resolvedAt: When })).max(500).default([]),
  /** An office job (a resident's report the office sent to me) marked done on the phone */
  jobsDone: z.array(z.object({ reportId: z.string().uuid(), note: z.string().trim().max(500).optional(), doneAt: When })).max(500).default([]),
  /** A collector asking an admin to fix a record that already reached the server */
  corrections: z
    .array(z.object({ id: z.string().uuid(), kind: z.enum(CORRECTION_KINDS), targetId: z.string().uuid(), to: z.string().trim().min(1).max(200), note: z.string().trim().max(500).optional(), createdAt: When }))
    .max(200)
    .default([]),
})
export type SyncBatch = z.infer<typeof SyncBody>

type Kind = 'properties' | 'residents' | 'bins' | 'scans' | 'reports' | 'resolutions' | 'jobsDone' | 'corrections'
export interface SyncResult {
  accepted: Record<Kind, string[]>
  rejected: { type: Kind; id: string; reason: string }[]
  serverTime: string
}

class Reject extends Error {}

/** A dashboard-placed bin locks to the first scan within this distance of its map pin… */
export const LOCK_RADIUS_M = 300
/** …taken with a GPS fix at least this good */
export const LOCK_ACCURACY_M = 50
/** The reason saved on a pickup logged before the bin's label arrived */
export const NO_LABEL_REASON = 'Label not up yet'

/** Times from the phone can't be in the future (a wrong phone clock); cap them at "now" */
const deviceTime = (s: string) => new Date(Math.min(Date.parse(s), Date.now()))

async function exists(q: Queryable, sql: string, params: unknown[]) {
  return (await q.query(sql, params)).rows.length > 0
}

export async function runSync(db: Db, cfg: Config, me: CollectorUser, b: SyncBatch): Promise<SyncResult> {
  const out: SyncResult = { accepted: { properties: [], residents: [], bins: [], scans: [], reports: [], resolutions: [], jobsDone: [], corrections: [] }, rejected: [], serverTime: new Date().toISOString() }
  const counts = { households: 0, duplicates: 0, scans: 0, unverified: 0, reports: 0 }
  const areas = (await db.query<{ id: string; polygon: LatLng[] }>('select id, polygon from areas')).rows

  // Each record is its own small transaction: one bad record never undoes the others
  async function each<T extends { id?: string; reportId?: string }>(type: Kind, items: T[], fn: (q: Queryable, item: T) => Promise<void>) {
    for (const item of items) {
      const id = (item.id ?? item.reportId)!
      try {
        await db.tx((q) => fn(q, item))
        out.accepted[type].push(id)
      } catch (e) {
        if (e instanceof Reject) out.rejected.push({ type, id, reason: e.message })
        else throw e
      }
    }
  }

  await each('properties', b.properties, async (q, p) => {
    if (await exists(q, 'select 1 from properties where id = $1', [p.id])) return // already have it
    const near = (await q.query<{ id: string; lat: number; lng: number }>(`select id, lat, lng from properties where removed_at is null and kind = 'household' and abs(lat - $1) < 0.001 and abs(lng - $2) < 0.001`, [p.lat, p.lng])).rows.find(
      (o) => distanceM([o.lat, o.lng], [p.lat, p.lng]) <= cfg.duplicateRadiusM,
    )
    const area = areas.find((a) => inPolygon([p.lat, p.lng], a.polygon))
    await q.query(
      `insert into properties (id, address, district, lat, lng, gps_accuracy, area_id, collection_days, registered_by, collector_id, access_note, registered_at, possible_duplicate_of)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $10, $11, $12)`,
      [p.id, p.address, p.district ?? null, p.lat, p.lng, p.accuracy ?? null, area?.id ?? null, [...new Set(p.days)].sort(), me.id, p.accessNote || null, deviceTime(p.registeredAt), near?.id ?? null],
    )
    counts.households++
    if (near) {
      counts.duplicates++
      await addEvent(q, 'duplicate', 'Possible duplicate household', { detail: `${p.address} is within ${cfg.duplicateRadiusM} m of another registered household`, link: '/review' })
    }
  })

  await each('residents', b.residents, async (q, r) => {
    if (await exists(q, 'select 1 from residents where id = $1', [r.id])) return
    if (!r.consent) throw new Reject('consent_missing: the resident has not agreed to their details being stored')
    if (!(await exists(q, 'select 1 from properties where id = $1', [r.propertyId]))) throw new Reject('unknown_household: send the household first')
    await q.query('insert into residents (id, property_id, full_name, phone, consent, consent_at, consent_by) values ($1, $2, $3, $4, true, $5, $6)', [r.id, await liveHousehold(q, r.propertyId), r.fullName, r.phone, deviceTime(r.consentAt), me.id])
  })

  await each('bins', b.bins, async (q, x) => {
    const mine = (await q.query('select qr_code from bins where id = $1', [x.id])).rows[0]
    if (mine) return
    if (!(await exists(q, 'select 1 from properties where id = $1', [x.propertyId]))) throw new Reject('unknown_household: send the household first')
    const qr = (await q.query<{ state: string }>('select state from qr_codes where code = $1', [x.qrCode])).rows[0]
    if (!qr) throw new Reject(`unknown_qr: ${x.qrCode} isn't one of our labels`)
    if (qr.state === 'retired') throw new Reject(`qr_retired: ${x.qrCode} was retired`)
    if (qr.state === 'linked') throw new Reject(`qr_in_use: ${x.qrCode} is already on another bin`)
    // Registered at the bin, so its GPS spot is exact from the start
    await q.query('insert into bins (id, property_id, waste_type, size, qr_code, lat, lng, created_by, created_at, gps_locked_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)', [x.id, await liveHousehold(q, x.propertyId), x.wasteType, x.size, x.qrCode, x.lat, x.lng, me.id, deviceTime(x.createdAt)])
    // The collector stuck it on the bin there and then, so it's delivered too
    await q.query(`update qr_codes set state = 'linked', linked_at = now(), delivered_at = now(), placed_on = 'bin' where code = $1`, [x.qrCode])
  })

  await each('scans', b.scans, async (q, s) => {
    if (await exists(q, 'select 1 from scans where id = $1', [s.id])) return
    if (s.noLabel && !s.binId) throw new Reject('no_label_needs_bin: a pickup without a label must say which bin')
    const bin = (
      await q.query<{ id: string; lat: number; lng: number; retired_at: string | null; gps_locked_at: string | null }>(
        s.binId ? 'select id, lat, lng, retired_at, gps_locked_at from bins where id = $1' : 'select id, lat, lng, retired_at, gps_locked_at from bins where qr_code = $1',
        [s.binId ?? s.qrCode],
      )
    ).rows[0]
    if (!bin) throw new Reject('unknown_bin: no bin with that ID or QR code')
    if (bin.retired_at) throw new Reject('bin_retired: this bin is out of service')
    let dist = s.lat != null && s.lng != null ? distanceM([s.lat, s.lng], [bin.lat, bin.lng]) : null
    // A bin an admin placed on the map: the first good scan near that spot sets its exact position
    if (!bin.gps_locked_at && !s.notCollectedReason && !s.noLabel && dist != null && dist <= LOCK_RADIUS_M && (s.accuracy ?? 0) <= LOCK_ACCURACY_M) {
      await q.query('update bins set lat = $2, lng = $3, gps_locked_at = $4 where id = $1', [bin.id, s.lat, s.lng, deviceTime(s.scannedAt)])
      dist = 0
    }
    const result = s.notCollectedReason ? 'not_collected' : !s.noLabel && dist != null && dist <= cfg.verifyRadiusM ? 'collected' : 'unverified'
    await q.query(
      'insert into scans (id, bin_id, collector_id, scanned_at, lat, lng, accuracy, distance_m, result, reason) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',
      [s.id, bin.id, me.id, deviceTime(s.scannedAt), s.lat ?? null, s.lng ?? null, s.accuracy ?? null, dist == null ? null : Math.round(dist), result, s.notCollectedReason ?? (s.noLabel ? NO_LABEL_REASON : null)],
    )
    counts.scans++
    if (result === 'unverified') counts.unverified++
  })

  await each('reports', b.reports, async (q, r) => {
    if (await exists(q, 'select 1 from reports where id = $1', [r.id])) return
    if (r.binId && !(await exists(q, 'select 1 from bins where id = $1', [r.binId]))) throw new Reject('unknown_bin')
    if (r.propertyId && !(await exists(q, 'select 1 from properties where id = $1', [r.propertyId]))) throw new Reject('unknown_household')
    await q.query('insert into reports (id, kind, bin_id, property_id, lat, lng, note, collector_id, reported_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)', [
      r.id, r.kind, r.binId ?? null, r.propertyId ? await liveHousehold(q, r.propertyId) : null, r.lat ?? null, r.lng ?? null, r.note ?? null, me.id, deviceTime(r.reportedAt),
    ])
    counts.reports++
    // A wrong label names the label, so the office can find and swap it
    const onLabel = r.kind === 'Wrong label' && r.binId ? (await q.query<{ qr_code: string | null }>('select qr_code from bins where id = $1', [r.binId])).rows[0]?.qr_code : null
    await addEvent(q, 'report', onLabel ? `Wrong label reported on ${onLabel}` : `${r.kind} reported`, { detail: `By ${me.name}${r.note ? ` · ${r.note.slice(0, 80)}` : ''}`, link: `/reports/${r.id}` })
  })

  await each('resolutions', b.resolutions, async (q, r) => {
    const rep = (await q.query<{ status: string; kind: string; reporter: string }>('select status, kind, reporter from reports where id = $1', [r.reportId])).rows[0]
    if (!rep) throw new Reject('unknown_report')
    // Resident reports are closed by the office only; an older app version can still send this
    if (rep.reporter !== 'collector') throw new Reject('office_only')
    if (rep.status === 'resolved') return
    await q.query(`update reports set status = 'resolved', resolved_at = $2, resolution = $3 where id = $1`, [r.reportId, deviceTime(r.resolvedAt), r.resolution])
    await addEvent(q, 'report_resolved', `${rep.kind} resolved`, { detail: `By ${me.name}`, link: `/reports/${r.reportId}` })
  })

  // An office job: only the collector it was sent to can mark it done. The report stays open; the office closes it.
  await each('jobsDone', b.jobsDone, async (q, j) => {
    const rep = (await q.query<{ job_collector_id: string | null; job_done_at: string | null; address: string | null }>(
      `select r.job_collector_id, r.job_done_at, p.address from reports r left join bins b on b.id = r.bin_id left join properties p on p.id = coalesce(r.property_id, b.property_id) where r.id = $1`,
      [j.reportId],
    )).rows[0]
    if (!rep || rep.job_collector_id !== me.id) throw new Reject('not_your_job')
    if (rep.job_done_at) return // already marked done, a retry
    await q.query('update reports set job_done_at = $2, job_note = $3 where id = $1', [j.reportId, deviceTime(j.doneAt), j.note || null])
    await addEvent(q, 'report', 'Office job done', { detail: `${me.name}${rep.address ? ` · ${rep.address}` : ''}`, link: `/reports/${j.reportId}` })
  })

  await each('corrections', b.corrections, async (q, c) => {
    if (await exists(q, 'select 1 from corrections where id = $1', [c.id])) return
    const cur = await currentTarget(q, c.kind, c.targetId)
    if (!cur) throw new Reject('unknown_record: the record you want to fix isn’t on the server, or was removed')
    if (c.kind === 'scan_result') {
      if ((cur as { collector_id?: string }).collector_id !== me.id) throw new Reject('not_yours: you can only correct your own pickups')
      if (!SCAN_TO.includes(c.to)) throw new Reject('bad_value: choose collected or couldn’t collect')
      if (c.to === 'not_collected' && (c.note ?? '').length < 3) throw new Reject('note_needed: say why it couldn’t be collected')
    }
    if (c.kind === 'bin_size' && !SIZES.includes(c.to)) throw new Reject('bad_value: not a bin size we use')
    if (c.kind === 'waste_type' && !WASTE_TYPES.includes(c.to)) throw new Reject('bad_value: not a waste type we use')
    if (c.kind === 'address' && c.to.length < 3) throw new Reject('bad_value: the address is too short')
    if (cur.value === c.to) throw new Reject('no_change: the record already says that')
    if (await exists(q, `select 1 from corrections where target_id = $1 and kind = $2 and status = 'pending'`, [c.targetId, c.kind]))
      throw new Reject('already_waiting: a fix for this is already waiting for an admin')
    await q.query(
      'insert into corrections (id, collector_id, kind, target_id, property_id, from_value, to_value, note, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
      [c.id, me.id, c.kind, c.targetId, cur.property_id, cur.value, c.to, c.note || null, deviceTime(c.createdAt)],
    )
    await addEvent(q, 'review', 'Correction to review', { detail: `${me.name}: ${KIND_LABEL[c.kind]} for ${cur.label}, ${valueWords(c.kind, cur.value)} → ${valueWords(c.kind, c.to)}`, link: '/review?tab=corrections' })
  })

  await db.query('update collectors set last_sync_at = now(), last_seen_at = now(), pending_count = $2, app_version = coalesce($3, app_version) where id = $1', [me.id, b.pendingAfter ?? 0, b.appVersion ?? null])

  const total = Object.values(out.accepted).reduce((s, a) => s + a.length, 0)
  if (counts.households || counts.scans) {
    const parts = [counts.households && `${counts.households} household${counts.households === 1 ? '' : 's'} registered`, counts.scans && `${counts.scans} scan${counts.scans === 1 ? '' : 's'}`, counts.unverified && `${counts.unverified} GPS unverified`].filter(Boolean)
    await addEvent(db, counts.unverified ? 'unverified' : 'sync', `${me.name} synced ${total} record${total === 1 ? '' : 's'}`, { detail: parts.join(' · '), link: '/collectors' })
  }
  return out
}
