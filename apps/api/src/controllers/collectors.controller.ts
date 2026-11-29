/* Admin: the field collectors and their app accounts */
import { BadRequestException, Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common'
import type { Request } from 'express'
import { z } from 'zod'
import { AdminGuard, AuthService, adminOf } from '../auth'
import { Db } from '../db'
import { addEvent } from '../events'
import { localDate, parse, startOfLocal } from '../lib'
import { Mailer, approvedEmail } from '../mailer'

const Phone = z.string().trim().min(7).max(20)
const NewCollector = z.object({ name: z.string().trim().min(2).max(100), phone: Phone, email: z.string().trim().toLowerCase().email().max(200) })
const EditCollector = NewCollector.partial()
const Id = z.string().uuid()
const SetContractor = z.object({ contractorId: z.string().uuid().nullable() })

@Controller('api/collectors')
@UseGuards(AdminGuard)
export class CollectorsController {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(Mailer) private readonly mailer: Mailer,
  ) {}

  /** Every collector with what they've done and how their phone last synced */
  @Get()
  async list() {
    const today = startOfLocal(localDate(Date.now()))
    const { rows } = await this.db.query(
      `select c.id, c.code, c.name, c.phone, c.email, c.active, c.first_signed_in_at, c.created_at,
              c.last_seen_at, c.last_sync_at, c.pending_count, c.app_version, c.status, c.self_signup, c.email_verified_at,
              c.contractor_id, k.name as contractor_name,
              (select count(*)::int from properties p where p.registered_by = c.id and p.removed_at is null) as households,
              (select count(*)::int from scans s where s.collector_id = c.id) as scans_total,
              (select count(*)::int from scans s where s.collector_id = c.id and s.scanned_at >= $1) as scans_today,
              (select count(*)::int from reports r where r.collector_id = c.id and r.reporter = 'collector') as reports,
              (select count(*)::int from reports r where r.subject_collector_id = c.id and r.dispute_decision = 'not_happened') as upheld_disputes,
              (select count(*)::int from reports r where r.subject_collector_id = c.id and r.kind = 'Problem with the collector') as resident_complaints
         from collectors c
         left join contractors k on k.id = c.contractor_id
        -- Sign-ups show once they've confirmed their email; declined ones are hidden
        where c.status = 'approved' or (c.status = 'pending' and c.email_verified_at is not null)
        order by c.status = 'pending' desc, c.active desc, c.code`,
      [today],
    )
    return { collectors: rows }
  }

  /** Where each collector's phone is now, and the path it took today, for the live map */
  @Get('live')
  async live() {
    const since = startOfLocal(localDate(Date.now()))
    const { rows } = await this.db.query(
      `select c.id, c.code, c.name, p.lat, p.lng, p.accuracy, p.at
         from collectors c
         join lateral (select lat, lng, accuracy, at from positions where collector_id = c.id and at >= $1 order by at desc limit 1) p on true
        where c.active and c.status = 'approved'
        order by c.code`,
      [since],
    )
    const trails = await this.db.query<{ collector_id: string; lat: number; lng: number }>(
      `select collector_id, lat, lng from positions where at >= $1 order by collector_id, at`,
      [since],
    )
    const byId = new Map<string, [number, number][]>()
    for (const t of trails.rows) {
      const a = byId.get(t.collector_id) ?? []
      a.push([t.lat, t.lng])
      byId.set(t.collector_id, a)
    }
    // Keep each trail light: at most 400 points, evenly spread
    const thin = (a: [number, number][]) => (a.length <= 400 ? a : a.filter((_, i) => i % Math.ceil(a.length / 400) === 0 || i === a.length - 1))
    return { collectors: rows.map((r: any) => ({ ...r, trail: thin(byId.get(r.id) ?? []) })), serverTime: new Date().toISOString() }
  }

  /** One collector with the residents' complaints and disputes about them, newest first (the resident's name is for the office only) */
  @Get(':id')
  async one(@Param('id') id: string) {
    parse(Id, id)
    const collector = await this.db.one('select id, code, name, active, status from collectors where id = $1', [id])
    if (!collector) throw new NotFoundException()
    const { rows: complaints } = await this.db.query(
      `select r.id, r.kind, r.reported_at, r.status, r.dispute_decision, ra.name as "from", p.id as property_id, p.address
         from reports r left join resident_accounts ra on ra.id = r.resident_id left join properties p on p.id = r.property_id
        where r.subject_collector_id = $1 order by r.reported_at desc`,
      [id],
    )
    return { collector, complaints }
  }

  /** Adds a collector. They sign in to the app with this email; the app emails them a code. */
  @Post()
  async create(@Body() body: unknown) {
    const b = parse(NewCollector, body)
    const existing = await this.db.one('select status from collectors where lower(email) = $1', [b.email])
    if (existing?.status === 'pending') throw new BadRequestException('This person already signed up in the app. Approve them under “Waiting for approval”.')
    if (existing) throw new BadRequestException('A collector with that email already exists.')
    const c = await this.db.one('insert into collectors (name, phone, email, must_change_password) values ($1, $2, $3, false) returning id, code, name, phone, email, active', [b.name, b.phone, b.email])
    await addEvent(this.db, 'collector', 'Collector added', { detail: `${c.name} (${c.code})`, link: '/collectors' })
    return { collector: c }
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: unknown) {
    parse(Id, id)
    const b = parse(EditCollector, body)
    const c = await this.db.one(
      'update collectors set name = coalesce($2, name), phone = coalesce($3, phone), email = coalesce($4, email) where id = $1 returning id, code, name, phone, email, active',
      [id, b.name ?? null, b.phone ?? null, b.email ?? null],
    )
    if (!c) throw new NotFoundException()
    return { collector: c }
  }

  /** Which contractor the collector works for (null: none) */
  @Put(':id/contractor')
  async setContractor(@Param('id') id: string, @Body() body: unknown) {
    parse(Id, id)
    const b = parse(SetContractor, body)
    if (b.contractorId && !(await this.db.one('select 1 from contractors where id = $1 and active', [b.contractorId]))) throw new BadRequestException('Choose a contractor that is switched on.')
    const c = await this.db.one('update collectors set contractor_id = $2 where id = $1 returning id, contractor_id', [id, b.contractorId])
    if (!c) throw new NotFoundException()
    return { collector: c }
  }

  /** Sign their phone out (lost or swapped phone). They sign in again with a new code. */
  @Post(':id/sign-out')
  @HttpCode(200)
  async signOut(@Param('id') id: string) {
    parse(Id, id)
    if (!(await this.db.one('select 1 from collectors where id = $1', [id]))) throw new NotFoundException()
    await this.auth.endAllSessions('collector', id)
    return { ok: true }
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  async deactivate(@Param('id') id: string) {
    parse(Id, id)
    const c = await this.db.one('update collectors set active = false where id = $1 returning name, code', [id])
    if (!c) throw new NotFoundException()
    await this.auth.endAllSessions('collector', id)
    await addEvent(this.db, 'collector', 'Collector deactivated', { detail: `${c.name} (${c.code})`, link: '/collectors' })
    return { ok: true }
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  async reactivate(@Param('id') id: string) {
    parse(Id, id)
    const c = await this.db.one(`update collectors set active = true where id = $1 and status = 'approved' returning name`, [id])
    if (!c) throw new NotFoundException()
    return { ok: true }
  }

  /** Let a collector who signed up in the app start work. Emails them that they can sign in. */
  @Post(':id/approve')
  @HttpCode(200)
  async approve(@Param('id') id: string, @Req() req: Request) {
    parse(Id, id)
    const c = await this.db.one(
      `update collectors set status = 'approved', active = true, decided_at = now(), decided_by = $2 where id = $1 and status = 'pending' and email_verified_at is not null returning id, code, name, email`,
      [id, adminOf(req).id],
    )
    if (!c) throw new NotFoundException('This sign-up isn’t waiting for approval any more.')
    await addEvent(this.db, 'collector', 'Collector approved', { detail: `${c.name} (${c.code})`, link: '/collectors' })
    // The approval stands even if the email can't be sent; the collector can still sign in
    let emailed = true
    try {
      await this.mailer.send(approvedEmail(c.email, c.name, c.code))
    } catch (e) {
      console.error('Could not send a collector approval email:', (e as Error)?.message ?? e)
      emailed = false
    }
    return { ok: true, emailed }
  }

  /** Turn down a sign-up. They can't sign in, and it leaves the list. */
  @Post(':id/decline')
  @HttpCode(200)
  async decline(@Param('id') id: string, @Req() req: Request) {
    parse(Id, id)
    const c = await this.db.one(`update collectors set status = 'declined', active = false, decided_at = now(), decided_by = $2 where id = $1 and status = 'pending' returning name, email`, [id, adminOf(req).id])
    if (!c) throw new NotFoundException('This sign-up isn’t waiting for approval any more.')
    await this.auth.endAllSessions('collector', id)
    await addEvent(this.db, 'collector', 'Sign-up declined', { detail: `${c.name} · ${c.email}`, link: '/collectors' })
    return { ok: true }
  }
}
