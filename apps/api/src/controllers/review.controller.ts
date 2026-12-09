/* Admin: the review queue. Possible duplicate households (merge them, or say they're
   different places) and corrections collectors asked for (approve or reject). */
import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Inject, NotFoundException, Param, Post, Req, UseGuards } from '@nestjs/common'
import type { Request } from 'express'
import { z } from 'zod'
import { AdminGuard, adminOf } from '../auth'
import { Db, type Queryable } from '../db'
import { Config } from '../config'
import { addEvent } from '../events'
import { NewBin, createHousehold } from '../households'
import { distanceM, parse } from '../lib'
import { Mailer, residentApprovedEmail, residentRejectedEmail } from '../mailer'
import { randomUUID } from 'node:crypto'
import { KIND_LABEL, applyCorrection, currentTarget, liveHousehold, valueWords, type CorrectionKind } from '../review'

const Id = z.string().uuid()
const Merge = z.object({ keep: z.enum(['existing', 'new']) })
const Approve = z.object({ note: z.string().trim().max(300).optional() })
const Reject = z.object({ note: z.string().trim().min(3, 'say why, so the collector knows').max(300) })

const SignupBin = NewBin.pick({ wasteType: true, size: true })
const SignupApprove = z.object({
  address: z.string().trim().min(3).max(200),
  district: z.string().trim().max(100).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(5000).optional(),
  days: z.array(z.number().int().min(0).max(6)).max(7),
  collectorId: z.string().uuid().nullable(),
  accessNote: z.string().trim().max(200).optional(),
  bins: z.array(SignupBin).max(6),
})
const SignupLink = z.object({ propertyId: z.string().uuid() })
const SignupReject = z.object({ reason: z.string().trim().min(3, 'say why, so the resident knows').max(300) })
const GONE = 'Someone already decided on this one. Refresh to see the latest.'

interface SignupRow {
  id: string
  name: string
  email: string
  phone: string
  signup: { consentAt?: string; kind?: 'household' | 'resident'; unit?: string | null } | null
}

const one = async <T = any>(q: Queryable, sql: string, params: unknown[]) => ((await q.query<T>(sql, params)).rows[0] ?? null) as T | null

/** Side-by-side facts about households, to judge whether two are the same place */
async function households(db: Db, ids: string[]) {
  if (!ids.length) return new Map<string, any>()
  const { rows } = await db.query(
    `select p.id, p.address, p.district, p.lat, p.lng, p.registered_at, p.collection_days, p.access_note, p.removed_at,
            a.name as area_name, c.name as registered_by_name, rc.name as collector_name,
            (select coalesce(json_agg(json_build_object('full_name', r.full_name, 'phone', r.phone, 'erased', r.erased_at is not null) order by r.consent_at), '[]'::json)
               from residents r where r.property_id = p.id) as residents,
            (select coalesce(json_agg(json_build_object('code', b.code, 'size', b.size, 'waste_type', b.waste_type) order by b.created_at), '[]'::json)
               from bins b where b.property_id = p.id and b.retired_at is null) as bins,
            (select count(*)::int from scans s join bins b on b.id = s.bin_id where b.property_id = p.id) as scans,
            (select max(s.scanned_at) from scans s join bins b on b.id = s.bin_id where b.property_id = p.id and s.result <> 'not_collected') as last_collected
       from properties p
       left join areas a on a.id = p.area_id
       left join collectors c on c.id = p.registered_by
       left join collectors rc on rc.id = p.collector_id
      where p.id = any($1::uuid[])`,
    [ids],
  )
  return new Map(rows.map((r: any) => [r.id, r]))
}

@Controller('api/review')
@UseGuards(AdminGuard)
export class ReviewController {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(Config) private readonly cfg: Config,
    @Inject(Mailer) private readonly mailer: Mailer,
  ) {}

  /** A sign-up the office can decide on: confirmed email, still pending. Locks the row for the rest of the transaction. */
  private async openSignup(q: Queryable, id: string) {
    const a = await one<SignupRow & { status: string; email_verified_at: string | null }>(q, `select id, name, email, phone, signup, status, email_verified_at from resident_accounts where id = $1 and self_signup and closed_at is null for update`, [id])
    if (!a) throw new NotFoundException('Sign-up not found.')
    if (a.status !== 'pending' || !a.email_verified_at) throw new ConflictException(GONE)
    return a
  }

  /** The resident's own row (name, phone, consent from the sign-up) on their household */
  private async addResidentRow(q: Queryable, a: SignupRow, propertyId: string, adminId: string) {
    const rid = randomUUID()
    await q.query('insert into residents (id, property_id, full_name, phone, consent, consent_at, consent_by_admin) values ($1, $2, $3, $4, true, $5, $6)', [rid, propertyId, a.name, a.phone, a.signup?.consentAt ?? new Date().toISOString(), adminId])
    return rid
  }

  /** Emailing is best effort: a decision stands even if the email can't be sent */
  private async tell(mail: Parameters<Mailer['send']>[0]) {
    try {
      await this.mailer.send(mail)
      return true
    } catch (e) {
      // Logged without the address, so the office's mail problems can be found
      console.error('Could not send a resident sign-up email:', (e as Error)?.message ?? e)
      return false
    }
  }

  /** How many things are waiting (for the menu badge) */
  @Get('counts')
  async counts() {
    const d = await this.db.one<{ n: number }>('select count(*)::int as n from properties where possible_duplicate_of is not null and duplicate_decision is null and removed_at is null')
    const c = await this.db.one<{ n: number }>(`select count(*)::int as n from corrections where status = 'pending'`)
    const s = await this.db.one<{ n: number }>(`select count(*)::int as n from resident_accounts where status = 'pending' and self_signup and email_verified_at is not null and closed_at is null`)
    const disputes = await this.db.one<{ n: number }>(`select count(*)::int as n from reports where kind = 'Disputed pickup' and status <> 'resolved'`)
    const rr = await this.db.one<{ n: number }>(`select count(*)::int as n from reports where reporter = 'resident' and kind <> 'Disputed pickup' and status in ('open', 'in_progress')`)
    return { duplicates: d!.n, corrections: c!.n, signups: s!.n, disputes: disputes!.n, residentReports: rr!.n }
  }

  @Get()
  async list() {
    // ---- possible duplicates waiting for a decision
    const flagged = (await this.db.query<{ id: string; possible_duplicate_of: string }>(
      'select id, possible_duplicate_of from properties where possible_duplicate_of is not null and duplicate_decision is null and removed_at is null order by registered_at desc',
    )).rows
    const pairs = await Promise.all(flagged.map(async (f) => ({ id: f.id, other: await liveHousehold(this.db, f.possible_duplicate_of) })))
    const facts = await households(this.db, [...new Set(pairs.flatMap((p) => [p.id, p.other]))])
    const duplicates = pairs
      .map((p) => {
        const n = facts.get(p.id)
        const e = facts.get(p.other)
        if (!n || !e || p.id === p.other) return null
        return { id: p.id, distance_m: Math.round(distanceM([n.lat, n.lng], [e.lat, e.lng])), incoming: n, existing: e, existing_removed: !!e.removed_at }
      })
      .filter(Boolean)

    // ---- corrections, waiting and recently decided
    const rows = (await this.db.query(
      `select c.id, c.kind, c.target_id, c.property_id, c.from_value, c.to_value, c.note, c.created_at, c.status, c.decided_at, c.decision_note,
              col.name as collector_name, col.code as collector_code, c.collector_id, p.address, a.name as decided_by_name
         from corrections c
         join collectors col on col.id = c.collector_id
         left join properties p on p.id = c.property_id
         left join admins a on a.id = c.decided_by
        where c.status = 'pending' or c.decided_at > now() - interval '30 days'
        order by case when c.status = 'pending' then 0 else 1 end, coalesce(c.decided_at, c.created_at) desc
        limit 200`,
    )).rows
    const corrections = await Promise.all(
      rows.map(async (c: any) => {
        const cur = c.status === 'pending' ? await currentTarget(this.db, c.kind, c.target_id) : null
        const scan = c.kind === 'scan_result' ? await this.db.one('select s.scanned_at, s.distance_m, s.reason, s.original_result, s.original_reason, b.code as bin_code from scans s join bins b on b.id = s.bin_id where s.id = $1', [c.target_id]) : null
        const bin = c.kind === 'bin_size' || c.kind === 'waste_type' ? await this.db.one('select code, size, waste_type from bins where id = $1', [c.target_id]) : null
        return {
          ...c,
          label: KIND_LABEL[c.kind as CorrectionKind],
          from_words: valueWords(c.kind, c.from_value),
          to_words: valueWords(c.kind, c.to_value),
          // Pending only: what the record says now (it may have changed since the collector asked)
          current_words: cur ? valueWords(c.kind, cur.value) : null,
          target_gone: c.status === 'pending' && !cur,
          scan,
          bin,
        }
      }),
    )

    // ---- duplicate decisions in the last 30 days
    const decidedDuplicates = (await this.db.query(
      `select p.id, p.address, p.duplicate_decision, p.duplicate_decided_at, p.merged_into, p.removed_at, e.id as other_id, e.address as other_address, e.removed_at as other_removed, e.merged_into as other_merged_into, a.name as decided_by_name
         from properties p left join properties e on e.id = p.possible_duplicate_of left join admins a on a.id = p.duplicate_decided_by
        where p.duplicate_decision is not null and p.duplicate_decided_at > now() - interval '30 days'
        order by p.duplicate_decided_at desc limit 50`,
    )).rows

    // ---- resident sign-ups waiting (email confirmed), with registered households close to the pin
    const waiting = (await this.db.query<{ id: string; name: string; email: string; phone: string; signup: { lat?: number; lng?: number; kind?: 'household' | 'resident'; unit?: string | null } | null; created_at: string }>(
      `select id, name, email, phone, signup, created_at from resident_accounts
        where status = 'pending' and self_signup and email_verified_at is not null and closed_at is null order by created_at desc`,
    )).rows
    const signups = await Promise.all(
      waiting.map(async (w) => {
        const { lat, lng } = w.signup ?? {}
        let nearby: { id: string; address: string; distance_m: number; has_account: boolean }[] = []
        if (typeof lat === 'number' && typeof lng === 'number') {
          const rows = (await this.db.query<{ id: string; address: string; lat: number; lng: number; has_account: boolean }>(
            `select p.id, p.address, p.lat, p.lng,
                    exists (select 1 from resident_accounts a where a.property_id = p.id and a.closed_at is null and a.status <> 'rejected') as has_account
               from properties p where p.removed_at is null and abs(p.lat - $1) < 0.01 and abs(p.lng - $2) < 0.01`,
            [lat, lng],
          )).rows
          nearby = rows
            .map((p) => ({ id: p.id, address: p.address, distance_m: Math.round(distanceM([p.lat, p.lng], [lat, lng])), has_account: p.has_account }))
            .filter((p) => p.distance_m <= this.cfg.duplicateRadiusM)
            .sort((x, y) => x.distance_m - y.distance_m)
        }
        // A resident shares an estate's address on purpose: the office sees how many others are registered at that pin
        return { ...w, kind: w.signup?.kind ?? 'household', unit: w.signup?.unit ?? null, same_address: nearby.length, nearby }
      }),
    )

    return {
      signups,
      duplicates,
      corrections: corrections.filter((c) => c.status === 'pending'),
      decided: { corrections: corrections.filter((c) => c.status !== 'pending'), duplicates: decidedDuplicates },
    }
  }

  /** Same place: merge the two households into one. Residents, bins, reports and photos move to the one kept. */
  @Post('duplicates/:id/merge')
  @HttpCode(200)
  async merge(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(Merge, body)
    const admin = adminOf(req)
    return this.db.tx(async (q) => {
      const f = await one(q, 'select id, possible_duplicate_of, duplicate_decision, removed_at from properties where id = $1 for update', [id])
      if (!f) throw new NotFoundException('Household not found.')
      if (!f.possible_duplicate_of || f.duplicate_decision || f.removed_at) throw new ConflictException('Someone already decided on this one. Refresh to see the latest.')
      const otherId = await liveHousehold(q, f.possible_duplicate_of)
      const other = await one(q, 'select id, removed_at from properties where id = $1 for update', [otherId])
      if (!other || other.removed_at || otherId === id) throw new ConflictException('The other household has been removed, so there is nothing to merge with. Choose “Different places” to clear the warning.')
      const keep = b.keep === 'new' ? id : otherId
      const drop = b.keep === 'new' ? otherId : id
      const d = await one(q, 'select collection_days, collector_id, access_note, area_id from properties where id = $1', [drop])
      // One household has one resident account: it moves with the merge, unless both households have one
      const live = `select 1 from resident_accounts where property_id = $1 and closed_at is null and status <> 'rejected'`
      if ((await one(q, live, [keep])) && (await one(q, live, [drop]))) throw new ConflictException('Both households have a resident account. Close one first.')
      for (const sql of [
        'update residents set property_id = $1 where property_id = $2',
        'update bins set property_id = $1 where property_id = $2',
        'update reports set property_id = $1 where property_id = $2',
        `update photos set owner_id = $1 where owner_type = 'property' and owner_id = $2`,
        'update corrections set property_id = $1 where property_id = $2',
        'update resident_accounts set property_id = $1 where property_id = $2',
        'update properties set possible_duplicate_of = $1 where possible_duplicate_of = $2 and id <> $1',
      ])
        await q.query(sql, [keep, drop])
      // Fill in anything the kept household is missing from the other one
      await q.query(
        `update properties set collection_days = case when coalesce(array_length(collection_days, 1), 0) = 0 then $2::smallint[] else collection_days end,
                               collector_id = coalesce(collector_id, $3), access_note = coalesce(access_note, $4), area_id = coalesce(area_id, $5)
          where id = $1`,
        [keep, d.collection_days ?? [], d.collector_id, d.access_note, d.area_id],
      )
      await q.query('update properties set removed_at = now(), merged_into = $1 where id = $2', [keep, drop])
      await q.query(`update properties set duplicate_decision = 'merged', duplicate_decided_at = now(), duplicate_decided_by = $2 where id = $1`, [id, admin.id])
      return { ok: true, kept: keep, removed: drop }
    })
  }

  /** Different places: clear the warning; both households stay as they are */
  @Post('duplicates/:id/separate')
  @HttpCode(200)
  async separate(@Param('id') id: string, @Req() req: Request) {
    parse(Id, id)
    const r = await this.db.one(
      `update properties set duplicate_decision = 'different', duplicate_decided_at = now(), duplicate_decided_by = $2
        where id = $1 and possible_duplicate_of is not null and duplicate_decision is null and removed_at is null returning id`,
      [id, adminOf(req).id],
    )
    if (!r) throw new ConflictException('Someone already decided on this one. Refresh to see the latest.')
    return { ok: true }
  }

  /** Approve: the record changes to what the collector asked for */
  @Post('corrections/:id/approve')
  @HttpCode(200)
  async approve(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(Approve, body ?? {})
    return this.db.tx(async (q) => {
      const c = await one(q, 'select id, kind, target_id, to_value, note, status from corrections where id = $1 for update', [id])
      if (!c) throw new NotFoundException('Correction not found.')
      if (c.status !== 'pending') throw new ConflictException('Someone already decided on this one. Refresh to see the latest.')
      await applyCorrection(q, c)
      await q.query(`update corrections set status = 'approved', decided_at = now(), decided_by = $2, decision_note = $3 where id = $1`, [id, adminOf(req).id, b.note || null])
      return { ok: true }
    })
  }

  /** Reject: nothing changes; the collector sees the reason on their phone */
  @Post('corrections/:id/reject')
  @HttpCode(200)
  async reject(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(Reject, body)
    const r = await this.db.one(
      `update corrections set status = 'rejected', decided_at = now(), decided_by = $2, decision_note = $3 where id = $1 and status = 'pending' returning id`,
      [id, adminOf(req).id, b.note],
    )
    if (!r) throw new ConflictException('Someone already decided on this one. Refresh to see the latest.')
    return { ok: true }
  }

  /** Approve as a new household: the household, its resident, its bins and a new label per bin (waiting to print) */
  @Post('signups/:id/approve')
  @HttpCode(200)
  async approveSignup(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(SignupApprove, body)
    const admin = adminOf(req)
    const out = await this.db.tx(async (q) => {
      const a = await this.openSignup(q, id)
      const h = await createHousehold(q, admin, { ...b, kind: a.signup?.kind ?? 'household', unit: a.signup?.unit ?? undefined, bins: b.bins.map((x) => ({ ...x, qrCode: 'new' as const })) }, this.cfg.duplicateRadiusM)
      const rid = await this.addResidentRow(q, a, h.id, admin.id)
      await q.query(`update resident_accounts set status = 'approved', property_id = $2, resident_row_id = $3, decided_at = now(), decided_by = $4 where id = $1`, [id, h.id, rid, admin.id])
      return { a, household: h.id, labels: h.labelsMade.length }
    })
    await addEvent(this.db, 'resident', 'Resident sign-up approved', { detail: `${b.address} · by ${admin.name}`, link: `/households/${out.household}` })
    const emailed = await this.tell(residentApprovedEmail(out.a.email, out.a.name))
    return { ok: true, household: { id: out.household }, labels: out.labels, emailed }
  }

  /** Link to a household that is already registered: no new labels. Refused when that household already has an account. */
  @Post('signups/:id/link')
  @HttpCode(200)
  async linkSignup(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(SignupLink, body)
    const admin = adminOf(req)
    const out = await this.db.tx(async (q) => {
      const a = await this.openSignup(q, id)
      if (a.signup?.kind === 'resident') throw new BadRequestException('A resident always gets their own bin, so approve them as new.')
      const p = await one<{ address: string }>(q, 'select address from properties where id = $1 and removed_at is null for update', [b.propertyId])
      if (!p) throw new BadRequestException('That household doesn’t exist any more.')
      if (await one(q, `select 1 from resident_accounts where property_id = $1 and closed_at is null and status <> 'rejected'`, [b.propertyId]))
        throw new ConflictException('That household already has a resident account. Reject this sign-up with a reason instead.')
      const rid = await this.addResidentRow(q, a, b.propertyId, admin.id)
      await q.query(`update resident_accounts set status = 'approved', property_id = $2, resident_row_id = $3, decided_at = now(), decided_by = $4 where id = $1`, [id, b.propertyId, rid, admin.id])
      return { a, address: p.address }
    })
    await addEvent(this.db, 'resident', 'Resident sign-up approved', { detail: `Linked to ${out.address} · by ${admin.name}`, link: `/households/${b.propertyId}` })
    const emailed = await this.tell(residentApprovedEmail(out.a.email, out.a.name))
    return { ok: true, household: { id: b.propertyId }, emailed }
  }

  /** Reject with a reason: they are emailed, see it when they try to sign in, and can sign up again */
  @Post('signups/:id/reject')
  @HttpCode(200)
  async rejectSignup(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(SignupReject, body)
    const admin = adminOf(req)
    const a = await this.db.tx(async (q) => {
      const a = await this.openSignup(q, id)
      await q.query(`update resident_accounts set status = 'rejected', reject_reason = $2, decided_at = now(), decided_by = $3 where id = $1`, [id, b.reason, admin.id])
      return a
    })
    await addEvent(this.db, 'resident', 'Resident sign-up rejected', { detail: `${b.reason} · by ${admin.name}`, link: '/review?tab=signups' })
    const emailed = await this.tell(residentRejectedEmail(a.email, a.name, b.reason))
    return { ok: true, emailed }
  }
}
