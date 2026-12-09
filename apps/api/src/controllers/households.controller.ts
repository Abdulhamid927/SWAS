/* Admin: households (properties) registered in the field, their residents,
   consent records, collection days, and data-protection requests. */
import { Body, ConflictException, Controller, Delete, Get, HttpCode, HttpException, Inject, NotFoundException, Param, Patch, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { AdminGuard, adminOf } from '../auth'
import { Config } from '../config'
import { Db } from '../db'
import { addEvent } from '../events'
import { removeFace } from '../faces'
import { Kind, NewHousehold, Unit, UNIT_NEEDED, createHousehold, sameAddress, setResidentEmail, workingCollector } from '../households'
import { EditUnit, NewUnit, addUnit, editUnit, eraseUnit, findUnit, householdForUnits, listUnits, removeUnit } from '../units'
import { parse } from '../lib'
import { Mailer, residentInstructionsEmail } from '../mailer'

const Id = z.string().uuid()
const Days = z.object({ days: z.array(z.number().int().min(0).max(6)).max(7) })
const Round = z.object({ collectorId: z.string().uuid().nullable().optional(), accessNote: z.string().trim().max(200).nullable().optional() })
const ResidentEmail = z.object({ email: z.string().trim().toLowerCase().email().max(200) })
const Erase = z.object({ reason: z.string().trim().min(3).max(300) })
const KindBody = z.object({ kind: Kind, unit: Unit.optional() }).superRefine((b, ctx) => {
  if (b.kind === 'resident' && !b.unit) ctx.addIssue({ code: 'custom', path: ['unit'], message: UNIT_NEEDED })
})
const BulkRound = z.object({ ids: z.array(z.string().uuid()).min(1).max(1000), collectorId: z.string().uuid().nullable() })

@Controller('api')
@UseGuards(AdminGuard)
export class HouseholdsController {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(Config) private readonly cfg: Config,
    @Inject(Mailer) private readonly mailer: Mailer,
  ) {}

  /** Add a household from the dashboard (a phone call, a walk-in, an office list), with its bins and their labels.
      The bins sit at the household's map pin until a collector's first scan at the bin sets their exact spot. */
  @Post('households')
  async add(@Body() body: unknown, @Req() req: Request) {
    const b = parse(NewHousehold, body)
    const me = adminOf(req)
    const out = await this.db.tx((q) => createHousehold(q, me, b, this.cfg.duplicateRadiusM))
    await addEvent(this.db, 'registration', 'Household added on the dashboard', { detail: `${b.address} · by ${me.name}${out.bins.length ? ` · ${out.bins.length} bin${out.bins.length === 1 ? '' : 's'}` : ''}`, link: `/households/${out.id}` })
    return { household: { id: out.id }, bins: out.bins, labelsMade: out.labelsMade, duplicate: out.duplicate, area: out.area }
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
      `select p.id, p.kind, p.unit, p.address, p.district, p.lat, p.lng, p.area_id, a.name as area_name, p.collection_days, p.registered_at,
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
    const residentAccount =
      (await this.db.one(`select id, email, status, first_signed_in_at, last_seen_at from resident_accounts where property_id = $1 and closed_at is null and status <> 'rejected'`, [id])) ?? null
    // On a big estate: everyone else registered at the same map pin (residents and households), so the office sees the whole estate
    const same_address = await sameAddress(this.db, id, p.lat, p.lng, this.cfg.duplicateRadiusM)
    const units = await listUnits(this.db, id)
    return { household: p, residents, bins, photos, scans, residentAccount, same_address, units }
  }

  /** Give the household a resident account, or change the email of the one it has (they are signed out everywhere) */
  @Put('households/:id/resident-account')
  async setResidentAccount(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(ResidentEmail, body)
    const out = await this.db.tx(async (q) => {
      const p = (await q.query<{ address: string }>('select address from properties where id = $1 and removed_at is null', [id])).rows[0]
      if (!p) throw new NotFoundException()
      return { address: p.address, ...(await setResidentEmail(q, adminOf(req), id, b.email)) }
    })
    // Live activity, without the bell; the address only, never the resident's name or email
    if (out.change !== 'same') await addEvent(this.db, 'resident', out.change === 'added' ? 'Resident account added' : 'Resident sign-in email changed', { detail: out.address, link: `/households/${id}`, read: true })
    return { residentAccount: (await this.detail(id)).residentAccount }
  }

  /** Email the resident how to sign in. A failed send is logged and answered with 502, so nothing is written to the audit log. */
  @Post('households/:id/resident-account/instructions')
  @HttpCode(200)
  async sendInstructions(@Param('id') id: string) {
    parse(Id, id)
    const a = await this.db.one<{ email: string; name: string }>(`select email, name from resident_accounts where property_id = $1 and closed_at is null and status = 'approved'`, [id])
    if (!a) throw new NotFoundException('This household has no resident account yet.')
    try {
      await this.mailer.send(residentInstructionsEmail(a.email, a.name))
      const p = await this.db.one<{ address: string }>('select address from properties where id = $1', [id])
      await addEvent(this.db, 'resident', 'Sign-in instructions emailed to a resident', { detail: p?.address, link: `/households/${id}`, read: true })
      return { ok: true, emailed: true }
    } catch (e) {
      console.error('Could not send resident sign-in instructions', e)
      throw new HttpException({ code: 'email_failed', message: 'The email couldn’t be sent. Try again in a few minutes.', emailed: false }, 502)
    }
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
      units: d.units.map((u: any) => ({ label: u.label, full_name: u.full_name, erased: u.erased, added_at: u.created_at })),
      resident_accounts: await this.accountsForExport(id),
    }
    res.setHeader('Content-Disposition', `attachment; filename="swas-household-${id.slice(0, 8)}.json"`)
    res.json(out)
  }

  /** The household's resident accounts (open and closed), with their sign-up details and the reports they sent */
  private async accountsForExport(propertyId: string) {
    const accounts = (
      await this.db.query(
        `select id, email, name, phone, status, self_signup, signup, created_at, email_verified_at,
                (select max(ph.received_at) from photos ph where ph.owner_type = 'resident_face' and ph.owner_id = resident_accounts.id) as profile_picture,
                case when status = 'approved' then decided_at end as approved_at, reject_reason, first_signed_in_at, last_seen_at, closed_at
           from resident_accounts where property_id = $1 order by created_at`,
        [propertyId],
      )
    ).rows
    const reports = (
      await this.db.query(
        `select r.resident_id, r.kind, r.note, r.status, r.reported_at, r.missed_date::text as missed_date, r.resolution, r.resolved_at,
                (select coalesce(json_agg(json_build_object('at', x.at, 'body', x.body) order by x.at), '[]'::json) from report_replies x where x.report_id = r.id) as replies
           from reports r where r.resident_id = any($1::uuid[]) order by r.reported_at`,
        [accounts.map((a: any) => a.id)],
      )
    ).rows
    return accounts.map(({ id, ...a }: any) => ({ ...a, reports: reports.filter((r: any) => r.resident_id === id).map(({ resident_id: _r, ...r }: any) => r) }))
  }

  /* ---- Units (flats or houses under a household), for the office: also for households with no sign-in.
     The audit rules in audit.ts record these with labels only, never a unit's person's name. ---- */

  @Post('households/:id/units')
  async addUnit(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(NewUnit, body)
    await householdForUnits(this.db, id)
    return { ok: true, id: (await addUnit(this.db, id, b, { admin: adminOf(req).id })).id }
  }

  @Patch('units/:id')
  async editUnit(@Param('id') id: string, @Body() body: unknown) {
    parse(Id, id)
    const b = parse(EditUnit, body)
    await findUnit(this.db, id)
    await editUnit(this.db, id, b)
    return { ok: true }
  }

  @Delete('units/:id')
  async removeUnit(@Param('id') id: string) {
    parse(Id, id)
    await findUnit(this.db, id)
    await removeUnit(this.db, id)
    return { ok: true }
  }

  /** Erase a unit's person's name on request: the label stays */
  @Post('units/:id/erase')
  @HttpCode(200)
  async eraseUnit(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    parse(Erase, body)
    await eraseUnit(this.db, id, adminOf(req).id)
    return { ok: true }
  }

  /** Switch a place between household and resident (someone picked the wrong one).
      A resident needs their house or flat; a household with units can't become a resident until they're removed. */
  @Put('households/:id/kind')
  async setKind(@Param('id') id: string, @Body() body: unknown) {
    parse(Id, id)
    const b = parse(KindBody, body)
    return this.db.tx(async (q) => {
      const p = (await q.query('select id from properties where id = $1 and removed_at is null for update', [id])).rows[0]
      if (!p) throw new NotFoundException('Household not found.')
      if (b.kind === 'resident' && (await q.query('select 1 from units where property_id = $1 and removed_at is null limit 1', [id])).rows.length)
        throw new ConflictException('Remove this household’s units first.')
      await q.query('update properties set kind = $2, unit = $3 where id = $1', [id, b.kind, b.kind === 'resident' ? b.unit : null])
      return { ok: true }
    })
  }

  /** Erase a resident's name and phone (they asked to be removed). The household and bin history stay, without the person. */
  @Post('residents/:id/erase')
  @HttpCode(200)
  async erase(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(Erase, body)
    // All of it or none of it: the resident row, their account and its sign-ins.
    // The audit entry (written by the recorder after this returns) and the event come only after the commit.
    const r = await this.db.tx(async (q) => {
      const r = (
        await q.query<{ property_id: string }>(
          `update residents set full_name = null, phone = null, erased_at = now(), erased_by = $2, erase_reason = $3
            where id = $1 and erased_at is null returning property_id`,
          [id, adminOf(req).id, b.reason],
        )
      ).rows[0]
      if (!r) throw new NotFoundException('Resident not found, or already erased.')
      // Their residents' dashboard account goes too: name, phone, sign-up details and email removed, closed and signed out everywhere.
      // The email becomes a placeholder on the reserved .invalid domain (the column can't be empty). A closed account is never
      // looked up for sign-in, sign-up or instructions, so nothing is ever sent to it.
      // The account is the one made for this resident, or one with no resident of its own once nobody named is left.
      const { rows: closed } = await q.query<{ id: string }>(
        `update resident_accounts a set email = 'removed-' || a.id || '@invalid', name = '', phone = '', signup = null, closed_at = coalesce(a.closed_at, now())
          where a.property_id = $1
            and (a.resident_row_id = $2 or (a.resident_row_id is null and not exists (select 1 from residents x where x.property_id = $1 and x.erased_at is null)))
          returning a.id`,
        [r.property_id, id],
      )
      if (closed.length) await q.query(`delete from sessions where kind = 'resident' and user_id = any($1::uuid[])`, [closed.map((c) => c.id)])
      return { ...r, closedIds: closed.map((c) => c.id) }
    })
    // Their profile picture goes with them (file and record)
    for (const aid of r.closedIds) await removeFace(this.cfg, this.db, 'resident', aid)
    await addEvent(this.db, 'resident_erased', 'Resident details erased', { detail: `On request · ${b.reason}`, link: `/households/${r.property_id}` })
    return { ok: true }
  }
}
