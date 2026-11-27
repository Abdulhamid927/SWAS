/* Admin: households (properties) registered in the field, their residents,
   consent records, collection days, and data-protection requests. */
import { BadRequestException, Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common'
import type { Request, Response } from 'express'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { AdminGuard, adminOf } from '../auth'
import { Config } from '../config'
import { Db, type Queryable } from '../db'
import { addEvent } from '../events'
import { LabelChoice, QrCode, makeLabel } from '../labels'
import { distanceM, inPolygon, parse, type LatLng } from '../lib'
import { LOCK_ACCURACY_M } from '../sync'

export { QrCode }

const Id = z.string().uuid()
const Days = z.object({ days: z.array(z.number().int().min(0).max(6)).max(7) })
const Round = z.object({ collectorId: z.string().uuid().nullable().optional(), accessNote: z.string().trim().max(200).nullable().optional() })
const Erase = z.object({ reason: z.string().trim().min(3).max(300) })
export const NewBin = z.object({ wasteType: z.enum(['General', 'Recyclable', 'Organic']), size: z.enum(['120 L', '240 L', '1,100 L']), qrCode: LabelChoice.nullable().optional() })
const NewHousehold = z.object({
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
  resident: z.object({ fullName: z.string().trim().min(2).max(100), phone: z.string().trim().min(7).max(20), consent: z.literal(true) }).optional(),
  bins: z.array(NewBin).max(6),
})
const BulkRound = z.object({ ids: z.array(z.string().uuid()).min(1).max(1000), collectorId: z.string().uuid().nullable() })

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

@Controller('api')
@UseGuards(AdminGuard)
export class HouseholdsController {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(Config) private readonly cfg: Config,
  ) {}

  /** Add a household from the dashboard (a phone call, a walk-in, an office list), with its bins and their labels.
      The bins sit at the household's map pin until a collector's first scan at the bin sets their exact spot. */
  @Post('households')
  async add(@Body() body: unknown, @Req() req: Request) {
    const b = parse(NewHousehold, body)
    const me = adminOf(req)
    const codes = b.bins.map((x) => x.qrCode).filter((c): c is string => !!c && c !== 'new')
    const locked = b.accuracy != null && b.accuracy <= LOCK_ACCURACY_M
    if (new Set(codes).size !== codes.length) throw new BadRequestException('Each bin needs its own label.')
    const id = randomUUID()
    const out = await this.db.tx(async (q) => {
      if (b.collectorId) await workingCollector(q, b.collectorId)
      for (const c of codes) await freeLabel(q, c)
      const areas = (await q.query<{ id: string; polygon: LatLng[] }>('select id, polygon from areas')).rows
      const area = areas.find((a) => inPolygon([b.lat, b.lng], a.polygon))
      const near = (await q.query<{ id: string; lat: number; lng: number }>('select id, lat, lng from properties where removed_at is null and abs(lat - $1) < 0.001 and abs(lng - $2) < 0.001', [b.lat, b.lng])).rows.find(
        (o) => distanceM([o.lat, o.lng], [b.lat, b.lng]) <= this.cfg.duplicateRadiusM,
      )
      await q.query(
        `insert into properties (id, address, district, lat, lng, area_id, collection_days, collector_id, access_note, registered_at, possible_duplicate_of, added_by_admin)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), $10, $11)`,
        [id, b.address, b.district || null, b.lat, b.lng, area?.id ?? null, [...new Set(b.days)].sort(), b.collectorId ?? null, b.accessNote || null, near?.id ?? null, me.id],
      )
      if (b.resident)
        await q.query('insert into residents (id, property_id, full_name, phone, consent, consent_at, consent_by_admin) values ($1, $2, $3, $4, true, now(), $5)', [randomUUID(), id, b.resident.fullName, b.resident.phone, me.id])
      const bins: Awaited<ReturnType<typeof insertBin>>[] = []
      for (const x of b.bins) bins.push(await insertBin(q, id, x, b.lat, b.lng, me.id, locked))
      if (near) await addEvent(q, 'duplicate', 'Possible duplicate household', { detail: `${b.address} is within ${this.cfg.duplicateRadiusM} m of another registered household`, link: '/review' })
      return { bins, labelsMade: bins.filter((x) => x.made).map((x) => x.qrCode as string), duplicate: !!near, area: area?.id ?? null }
    })
    await addEvent(this.db, 'registration', 'Household added on the dashboard', { detail: `${b.address} · by ${me.name}${out.bins.length ? ` · ${out.bins.length} bin${out.bins.length === 1 ? '' : 's'}` : ''}`, link: `/households/${id}` })
    return { household: { id }, ...out }
  }

  /** Put many households on one collector's round at once (or take them off every round) */
  @Post('households/round')
  @HttpCode(200)
  async bulkRound(@Body() body: unknown) {
    const b = parse(BulkRound, body)
    return this.db.tx(async (q) => {
      if (b.collectorId) await workingCollector(q, b.collectorId)
      const { rows } = await q.query('update properties set collector_id = $2 where id = any($1) and removed_at is null returning id', [[...new Set(b.ids)], b.collectorId])
      if (!rows.length) throw new NotFoundException('None of those households were found.')
      return { updated: rows.length }
    })
  }

  @Get('households')
  async list(@Query('q') q?: string, @Query('area') area?: string) {
    const params: unknown[] = []
    let where = 'p.removed_at is null'
    if (q?.trim()) {
      params.push(`%${q.trim().toLowerCase()}%`)
      where += ` and (lower(p.address) like $${params.length} or exists (select 1 from residents r where r.property_id = p.id and (lower(r.full_name) like $${params.length} or r.phone like $${params.length})))`
    }
    if (area) {
      params.push(area)
      where += ` and p.area_id = $${params.length}`
    }
    const { rows } = await this.db.query(
      `select p.id, p.address, p.district, p.lat, p.lng, p.area_id, a.name as area_name, p.collection_days, p.registered_at,
              case when p.duplicate_decision is null then p.possible_duplicate_of end as possible_duplicate_of, c.name as registered_by_name, p.collector_id, rc.name as collector_name, p.access_note,
              (select json_agg(json_build_object('id', r.id, 'full_name', r.full_name, 'phone', r.phone, 'erased', r.erased_at is not null)) from residents r where r.property_id = p.id) as residents,
              (select count(*)::int from bins b where b.property_id = p.id and b.retired_at is null) as bins,
              (select max(s.scanned_at) from scans s join bins b on b.id = s.bin_id where b.property_id = p.id and s.result <> 'not_collected') as last_collected
         from properties p
         left join areas a on a.id = p.area_id
         left join collectors c on c.id = p.registered_by
         left join collectors rc on rc.id = p.collector_id
        where ${where}
        order by p.registered_at desc, p.address`,
      params,
    )
    return { households: rows }
  }

  @Get('households/:id')
  async detail(@Param('id') id: string) {
    parse(Id, id)
    const p = await this.db.one(
      `select p.*, a.name as area_name, c.name as registered_by_name, c.code as registered_by_code, rc.name as collector_name, rc.code as collector_code, ad.name as added_by_admin_name
         from properties p left join areas a on a.id = p.area_id left join collectors c on c.id = p.registered_by
         left join collectors rc on rc.id = p.collector_id left join admins ad on ad.id = p.added_by_admin where p.id = $1`,
      [id],
    )
    if (!p) throw new NotFoundException()
    if (p.duplicate_decision) p.possible_duplicate_of = null
    if (p.merged_into) p.merged_into_address = (await this.db.one('select address from properties where id = $1', [p.merged_into]))?.address ?? null
    const residents = (
      await this.db.query(
        `select r.id, r.full_name, r.phone, r.consent, r.consent_at, r.erased_at, r.erase_reason, coalesce(c.name, ad.name) as consent_by_name, c.code as consent_by_code
           from residents r left join collectors c on c.id = r.consent_by left join admins ad on ad.id = r.consent_by_admin where r.property_id = $1 order by r.consent_at`,
        [id],
      )
    ).rows
    const bins = (
      await this.db.query(
        `select b.id, b.code, b.waste_type, b.size, b.qr_code, b.lat, b.lng, b.created_at, b.retired_at, b.retired_reason, b.gps_locked_at, b.replaced_qr_codes, q.printed_count, q.delivered_at, q.placed_on
           from bins b left join qr_codes q on q.code = b.qr_code where b.property_id = $1 order by b.created_at`,
        [id],
      )
    ).rows
    const photos = (await this.db.query(`select id, owner_type, owner_id, taken_at from photos where (owner_type = 'property' and owner_id = $1) or (owner_type = 'bin' and owner_id = any(select id from bins where property_id = $1)) order by taken_at`, [id])).rows
    const scans = (
      await this.db.query(
        `select s.id, s.scanned_at, s.result, s.distance_m, s.reason, b.code as bin_code, c.name as collector_name
           from scans s join bins b on b.id = s.bin_id join collectors c on c.id = s.collector_id
          where b.property_id = $1 order by s.scanned_at desc limit 50`,
        [id],
      )
    ).rows
    return { household: p, residents, bins, photos, scans }
  }

  /** Custom collection days for one household (0 = Sunday … 6 = Saturday) */
  @Put('households/:id/days')
  async setDays(@Param('id') id: string, @Body() body: unknown) {
    parse(Id, id)
    const b = parse(Days, body)
    const days = [...new Set(b.days)].sort()
    const p = await this.db.one('update properties set collection_days = $2 where id = $1 returning id, collection_days', [id, days])
    if (!p) throw new NotFoundException()
    return { household: p }
  }

  /** Which collector's round the household is on, and the note on how to reach the bin */
  @Put('households/:id/round')
  async setRound(@Param('id') id: string, @Body() body: unknown) {
    parse(Id, id)
    const b = parse(Round, body)
    if (b.collectorId && !(await this.db.one('select 1 from collectors where id = $1', [b.collectorId]))) throw new NotFoundException('Collector not found.')
    const sets: string[] = []
    const params: unknown[] = [id]
    if (b.collectorId !== undefined) {
      params.push(b.collectorId)
      sets.push(`collector_id = $${params.length}`)
    }
    if (b.accessNote !== undefined) {
      params.push(b.accessNote || null)
      sets.push(`access_note = $${params.length}`)
    }
    if (!sets.length) return { ok: true }
    const p = await this.db.one(`update properties set ${sets.join(', ')} where id = $1 returning id, collector_id, access_note`, params)
    if (!p) throw new NotFoundException()
    return { household: p }
  }

  /** Everything stored about the people in one household, as a file (data-protection request) */
  @Get('households/:id/export')
  async export(@Param('id') id: string, @Res() res: Response) {
    const d = await this.detail(id)
    const out = {
      exported_at: new Date().toISOString(),
      note: 'All personal data SWAS holds for this household (Urbanice waste collection pilot for AEPB).',
      household: { address: d.household.address, district: d.household.district, location: [d.household.lat, d.household.lng], collection_days: d.household.collection_days, registered_at: d.household.registered_at },
      residents: d.residents.map((r: any) => ({ full_name: r.full_name, phone: r.phone, consent: r.consent, consent_at: r.consent_at, consent_recorded_by: r.consent_by_name, erased_at: r.erased_at })),
      bins: d.bins.map((b: any) => ({ code: b.code, waste_type: b.waste_type, size: b.size })),
      collections: d.scans.map((s: any) => ({ at: s.scanned_at, result: s.result })),
    }
    res.setHeader('Content-Disposition', `attachment; filename="swas-household-${id.slice(0, 8)}.json"`)
    res.json(out)
  }

  /** Erase a resident's name and phone (they asked to be removed). The household and bin history stay, without the person. */
  @Post('residents/:id/erase')
  @HttpCode(200)
  async erase(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(Erase, body)
    const r = await this.db.one(
      `update residents set full_name = null, phone = null, erased_at = now(), erased_by = $2, erase_reason = $3
        where id = $1 and erased_at is null returning property_id`,
      [id, adminOf(req).id, b.reason],
    )
    if (!r) throw new NotFoundException('Resident not found, or already erased.')
    await addEvent(this.db, 'resident_erased', 'Resident details erased', { detail: `On request · ${b.reason}`, link: `/households/${r.property_id}` })
    return { ok: true }
  }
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
