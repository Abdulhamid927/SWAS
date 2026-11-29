/* Admin: reports, photos, pilot areas, notifications, and a health check */
import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common'
import type { Request, Response } from 'express'
import { createReadStream } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { AdminGuard, adminOf } from '../auth'
import { Config } from '../config'
import { Db } from '../db'
import { addEvent } from '../events'
import { inPolygon, parse, type LatLng } from '../lib'
import { DISPUTE_UPHELD, NEVER_A_JOB } from '../residents'
import { applyCorrection } from '../review'

const Id = z.string().uuid()
const AreaBody = z.object({
  name: z.string().trim().min(2).max(80),
  // At least a triangle, at most 500 corners, each [lat, lng]
  polygon: z.array(z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)])).min(3).max(500),
})
const Reply = z.object({ body: z.string().trim().min(1).max(1000) })
const SetStatus = z.object({ status: z.enum(['open', 'in_progress']) })
const Resolve = z.object({ note: z.string().trim().min(3).max(1000) })
const Decide = z.object({ decision: z.enum(['confirmed', 'not_happened']), note: z.string().trim().min(3).max(1000) })
const Job = z.object({ collectorId: z.string().uuid(), instruction: z.string().trim().min(3).max(300) })
const ALREADY = 'This report is already resolved.'
const RESIDENT_ONLY = 'Only a resident’s report has a status and replies for the resident.'
const DECIDE_DISPUTE = 'Decide a disputed pickup with “Pickup confirmed” or “Pickup didn’t happen”.'

// What the office sees about a report. Collector reports have no resident; resident reports have no collector_id.
const REPORT_COLUMNS = `r.*, c.name as collector_name, b.code as bin_code, coalesce(r.property_id, b.property_id) as property_id, p.address,
  ra.name as reporter_name, sub.name as subject_name, sub.code as subject_code, jc.name as job_collector_name`
const REPORT_FROM = `from reports r
  left join collectors c on c.id = r.collector_id
  left join bins b on b.id = r.bin_id
  left join properties p on p.id = coalesce(r.property_id, b.property_id)
  left join resident_accounts ra on ra.id = r.resident_id
  left join collectors sub on sub.id = r.subject_collector_id
  left join collectors jc on jc.id = r.job_collector_id`

/** Group the joined columns into the objects the dashboard reads */
function shape(r: any) {
  const { reporter_name, subject_name, subject_code, job_collector_name, ...rest } = r
  return {
    ...rest,
    reported_by: r.reporter === 'resident' ? { name: reporter_name ?? null, property_id: r.property_id ?? null, address: r.address ?? null } : null,
    subject_collector: r.subject_collector_id ? { id: r.subject_collector_id, name: subject_name, code: subject_code } : null,
    job: r.job_collector_id ? { collector_id: r.job_collector_id, collector_name: job_collector_name, instruction: r.job_instruction, sent_at: r.job_sent_at, done_at: r.job_done_at, note: r.job_note } : null,
  }
}

@Controller('api')
export class MiscController {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(Config) private readonly cfg: Config,
  ) {}

  /** Is the server up, and which database is it using (no sign-in needed) */
  @Get('health')
  health() {
    return { ok: true, db: this.db.kind, dataset: this.cfg.dataset, time: new Date().toISOString() }
  }

  /* ---------------- reports (collectors and residents send them; the office replies and decides) ---------------- */
  @Get('reports')
  @UseGuards(AdminGuard)
  async reports(@Query('status') status?: string, @Query('from') from?: string) {
    const params: unknown[] = []
    const where: string[] = []
    if (status === 'open' || status === 'in_progress' || status === 'resolved') where.push(`r.status = $${params.push(status)}`)
    if (from === 'collector' || from === 'resident') where.push(`r.reporter = $${params.push(from)}`)
    const { rows } = await this.db.query(
      `select ${REPORT_COLUMNS},
              (select json_agg(json_build_object('id', ph.id, 'type', ph.owner_type) order by ph.taken_at) from photos ph where ph.owner_id = r.id and ph.owner_type in ('report', 'report_after')) as photos
         ${REPORT_FROM}
         ${where.length ? `where ${where.join(' and ')}` : ''} order by r.reported_at desc`,
      params,
    )
    return { reports: rows.map(shape) }
  }

  @Get('reports/:id')
  @UseGuards(AdminGuard)
  async report(@Param('id') id: string) {
    parse(Id, id)
    const r = await this.db.one(`select ${REPORT_COLUMNS} ${REPORT_FROM} where r.id = $1`, [id])
    if (!r) throw new NotFoundException()
    const photos = (await this.db.query(`select id, owner_type, taken_at from photos where owner_id = $1 and owner_type in ('report', 'report_after') order by taken_at`, [id])).rows
    const replies = (await this.db.query(`select rp.at, rp.body, a.name as admin_name from report_replies rp left join admins a on a.id = rp.admin_id where rp.report_id = $1 order by rp.at, rp.id`, [id])).rows
    const scan = r.scan_id
      ? await this.db.one(
          `select s.id, s.scanned_at, s.result, s.original_result, c.name as collector_name, c.code as collector_code from scans s left join collectors c on c.id = s.collector_id where s.id = $1`,
          [r.scan_id],
        )
      : null
    return { report: shape(r), photos, replies, scan: scan ?? null }
  }

  /** The office writes back; the resident reads it in the app. Recorded in the audit log only (no bell). */
  @Post('reports/:id/replies')
  @UseGuards(AdminGuard)
  @HttpCode(200)
  async reply(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(Reply, body)
    const r = await this.db.one<{ kind: string; reporter: string; address: string | null }>(
      'select r.kind, r.reporter, p.address from reports r left join bins b on b.id = r.bin_id left join properties p on p.id = coalesce(r.property_id, b.property_id) where r.id = $1',
      [id],
    )
    if (!r) throw new NotFoundException()
    if (r.reporter !== 'resident') throw new ConflictException(RESIDENT_ONLY)
    await this.db.query('insert into report_replies (report_id, admin_id, body) values ($1, $2, $3)', [id, adminOf(req).id, b.body])
    // In Live activity without ringing the bell; only the address, never what the resident or the office wrote
    await addEvent(this.db, 'report', `Office replied to a resident: ${r.kind}`, { detail: r.address ?? undefined, link: `/reports/${id}`, read: true })
    return { ok: true }
  }

  /** Open or in progress (resolving has its own step) */
  @Post('reports/:id/status')
  @UseGuards(AdminGuard)
  @HttpCode(200)
  async setStatus(@Param('id') id: string, @Body() body: unknown) {
    parse(Id, id)
    const b = parse(SetStatus, body)
    const who = await this.db.one<{ reporter: string }>('select reporter from reports where id = $1', [id])
    if (!who) throw new NotFoundException()
    if (who.reporter !== 'resident') throw new ConflictException(RESIDENT_ONLY)
    const r = await this.db.one(`update reports set status = $2 where id = $1 and status <> 'resolved' returning id, kind`, [id, b.status])
    if (!r) throw await this.missingOrResolved(id)
    await addEvent(this.db, 'report', b.status === 'in_progress' ? `Report in progress: ${r.kind}` : `Report reopened: ${r.kind}`, { link: `/reports/${id}`, read: true })
    return { ok: true }
  }

  @Post('reports/:id/resolve')
  @UseGuards(AdminGuard)
  @HttpCode(200)
  async resolve(@Param('id') id: string, @Body() body: unknown) {
    parse(Id, id)
    const b = parse(Resolve, body)
    // A dispute changes a scan only through its own decision, so it can't just be resolved
    if ((await this.db.one<{ kind: string }>('select kind from reports where id = $1', [id]))?.kind === 'Disputed pickup') throw new ConflictException(DECIDE_DISPUTE)
    const r = await this.db.one(`update reports set status = 'resolved', resolution = $2, resolved_at = now() where id = $1 and status <> 'resolved' returning id, kind`, [id, b.note])
    if (!r) throw await this.missingOrResolved(id)
    await addEvent(this.db, 'report', `Report resolved: ${r.kind}`, { link: `/reports/${id}`, read: true })
    return { ok: true }
  }

  /** Decide a resident's dispute. "Didn’t happen" marks the scan not collected through the same path as an approved correction, and resolves the report, in one go. */
  @Post('reports/:id/dispute')
  @UseGuards(AdminGuard)
  @HttpCode(200)
  async dispute(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(Decide, body)
    const admin = adminOf(req)
    await this.db.tx(async (q) => {
      const r = (await q.query<{ kind: string; status: string; scan_id: string | null }>('select kind, status, scan_id from reports where id = $1 for update', [id])).rows[0]
      if (!r) throw new NotFoundException()
      if (r.kind !== 'Disputed pickup' || !r.scan_id) throw new ConflictException('This report isn’t a disputed pickup.')
      if (r.status === 'resolved') throw new ConflictException(ALREADY)
      if (b.decision === 'not_happened') await applyCorrection(q, { kind: 'scan_result', target_id: r.scan_id, to_value: 'not_collected', note: DISPUTE_UPHELD + b.note })
      await q.query(`update reports set status = 'resolved', resolution = $2, resolved_at = now(), dispute_decision = $3, decided_by = $4, decided_at = now() where id = $1`, [id, b.note, b.decision, admin.id])
      await addEvent(q, 'report', b.decision === 'not_happened' ? 'Dispute upheld: pickup didn’t happen' : 'Dispute decided: pickup confirmed', { link: `/reports/${id}`, read: true })
    })
    return { ok: true }
  }

  /** Send a resident's report to a collector as a job. Disputes and complaints about a collector never go to a collector. */
  @Post('reports/:id/job')
  @UseGuards(AdminGuard)
  @HttpCode(200)
  async sendJob(@Param('id') id: string, @Body() body: unknown) {
    parse(Id, id)
    const b = parse(Job, body)
    const r = await this.db.one('select kind, reporter, status from reports where id = $1', [id])
    if (!r) throw new NotFoundException()
    if (NEVER_A_JOB.includes(r.kind) || r.reporter !== 'resident') throw new ConflictException('This report can’t be sent to a collector.')
    if (r.status === 'resolved') throw new ConflictException(ALREADY)
    const c = await this.db.one(`select name, code from collectors where id = $1 and status = 'approved' and active`, [b.collectorId])
    if (!c) throw new BadRequestException('Choose a collector who is approved and switched on.')
    const sent = await this.db.one(`update reports set job_collector_id = $2, job_instruction = $3, job_sent_at = now(), job_done_at = null, job_note = null, status = 'in_progress' where id = $1 and status <> 'resolved' returning id`, [id, b.collectorId, b.instruction])
    if (!sent) throw new ConflictException(ALREADY)
    await addEvent(this.db, 'report', `Report sent to ${c.name} (${c.code}): ${r.kind}`, { link: `/reports/${id}`, read: true })
    return { ok: true }
  }

  private async missingOrResolved(id: string) {
    return (await this.db.one('select 1 from reports where id = $1', [id])) ? new ConflictException(ALREADY) : new NotFoundException()
  }

  /* ---------------- photos ---------------- */
  @Get('photos/:id')
  @UseGuards(AdminGuard)
  async photo(@Param('id') id: string, @Res() res: Response) {
    parse(Id, id)
    const p = await this.db.one('select path, mime from photos where id = $1', [id])
    if (!p) throw new NotFoundException()
    res.setHeader('Content-Type', p.mime)
    res.setHeader('Cache-Control', 'private, max-age=86400')
    createReadStream(join(this.cfg.storageDir, p.path))
      .on('error', () => res.status(404).end())
      .pipe(res)
  }

  /* ---------------- pilot areas (drawn on the dashboard map) ---------------- */
  @Get('areas')
  @UseGuards(AdminGuard)
  async areas() {
    const { rows } = await this.db.query(`select a.*, (select count(*)::int from properties p where p.area_id = a.id and p.removed_at is null) as households from areas a order by a.name`)
    return { areas: rows }
  }

  @Post('areas')
  @UseGuards(AdminGuard)
  async createArea(@Body() body: unknown) {
    const b = parse(AreaBody, body)
    const a = await this.db.one('insert into areas (name, polygon) values ($1, $2) returning *', [b.name, JSON.stringify(b.polygon)])
    return { area: a, households: await this.placeHouseholds() }
  }

  @Put('areas/:id')
  @UseGuards(AdminGuard)
  async updateArea(@Param('id') id: string, @Body() body: unknown) {
    parse(Id, id)
    const b = parse(AreaBody, body)
    const a = await this.db.one('update areas set name = $2, polygon = $3, updated_at = now() where id = $1 returning *', [id, b.name, JSON.stringify(b.polygon)])
    if (!a) throw new NotFoundException()
    return { area: a, households: await this.placeHouseholds() }
  }

  @Delete('areas/:id')
  @UseGuards(AdminGuard)
  async deleteArea(@Param('id') id: string) {
    parse(Id, id)
    const a = await this.db.one('delete from areas where id = $1 returning id', [id])
    if (!a) throw new NotFoundException()
    await this.placeHouseholds()
    return { ok: true }
  }

  /** Put every household in the area its GPS falls in (after areas change). Returns how many moved. */
  private async placeHouseholds() {
    const areas = (await this.db.query<{ id: string; polygon: LatLng[] }>('select id, polygon from areas order by created_at')).rows
    const props = (await this.db.query<{ id: string; lat: number; lng: number; area_id: string | null }>('select id, lat, lng, area_id from properties')).rows
    let moved = 0
    for (const p of props) {
      const want = areas.find((a) => inPolygon([p.lat, p.lng], a.polygon))?.id ?? null
      if (want !== p.area_id) {
        await this.db.query('update properties set area_id = $2 where id = $1', [p.id, want])
        moved++
      }
    }
    return { moved }
  }

  /* ---------------- notifications ---------------- */
  @Get('events')
  @UseGuards(AdminGuard)
  async events(@Query('limit') limit?: string) {
    const n = Math.min(Math.max(Number(limit) || 30, 1), 200)
    const { rows } = await this.db.query(`select * from events order by at desc limit ${n}`)
    const unread = (await this.db.one<{ n: number }>('select count(*)::int as n from events where read_at is null'))!.n
    return { events: rows, unread }
  }

  @Post('events/read-all')
  @HttpCode(200)
  @UseGuards(AdminGuard)
  async readAll() {
    await this.db.query('update events set read_at = now() where read_at is null')
    return { ok: true }
  }

  @Post('events/:id/read')
  @HttpCode(200)
  @UseGuards(AdminGuard)
  async read(@Param('id') id: string) {
    await this.db.query('update events set read_at = coalesce(read_at, now()) where id = $1', [Number(id) || 0])
    return { ok: true }
  }
}
