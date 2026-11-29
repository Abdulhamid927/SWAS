/* ------------------------------------------------------------------
   The residents' app API. Sign in with an emailed code; the token is
   sent as "Authorization: Bearer <token>" (like the collector app).
------------------------------------------------------------------- */
import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, HttpException, Inject, NotFoundException, Param, Post, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import type { Request, Response } from 'express'
import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { writeAudit } from '../audit'
import { PictureUpload, removeFace, setFace } from '../faces'
import { AuthService, ResidentGuard, residentOf, tokenFrom } from '../auth'
import { Config } from '../config'
import { Db } from '../db'
import { addEvent } from '../events'
import { NewBin } from '../households'
import { localDate, parse, startOfLocal } from '../lib'
import { checkPhoto, savePhoto } from '../photos'
import { KIND_WORDS, RESIDENT_KINDS, RESIDENT_REPORTS_PER_DAY, canDispute, collectorShown, homeFrom, labelWords, monthStart, nextPickup } from '../residents'
import { dueBetween } from '../schedule'
import { recordSignIn } from '../signins'

const Email = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200) })
const SignUp = Email.extend({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(7).max(20),
  address: z.string().trim().min(3).max(200),
  district: z.string().trim().max(100).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(5000).optional(),
  bins: z.array(NewBin.pick({ wasteType: true, size: true })).min(1).max(6),
  accessNote: z.string().trim().max(200).optional(),
  consent: z.literal(true, { message: 'Please agree so the office can use your details' }),
})
const Before = z.object({ before: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-01-31').optional() })
const Verify = Email.extend({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') })

/** Multipart fields all arrive as text: an empty one means "not given" */
const blank = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v)
const Report = z
  .object({
    id: z.string().uuid(),
    kind: z.enum([...RESIDENT_KINDS, 'Disputed pickup']),
    note: z.string().trim().max(1000).default(''),
    binId: z.preprocess(blank, z.string().uuid().optional()),
    lat: z.preprocess(blank, z.coerce.number().min(-90).max(90).optional()),
    lng: z.preprocess(blank, z.coerce.number().min(-180).max(180).optional()),
    scanId: z.preprocess(blank, z.string().uuid().optional()),
    missedDate: z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-01-31').optional()),
  })
  .superRefine((r, ctx) => {
    if ((r.kind === 'Problem with the collector' || r.kind === 'Safety or something else') && r.note.length < 3) ctx.addIssue({ code: 'custom', path: ['note'], message: 'Tell us a little about it (at least 3 letters)' })
    if (r.kind === 'Disputed pickup' && !r.scanId) ctx.addIssue({ code: 'custom', path: ['scanId'], message: 'Choose the pickup you are disputing' })
  })
const TOO_OLD = 'You can only report pickups from the last 7 days.'
const ALREADY_DISPUTED = 'You’ve already said this pickup didn’t happen.'
const ALREADY_MISSED = 'You’ve already reported this day.'

export interface PickupDay {
  date: string
  status: 'collected' | 'missed' | 'not_collected' | 'pending'
  scanId: string | null
  at: string | null
  reason: string | null
  canDispute: boolean
  canReportMissed: boolean
  disputed: boolean
  missedReported: boolean
}

/** Days shown per page of pickup history */
const PAGE_DAYS = 30

const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

@Controller('res')
export class ResidentController {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(Config) private readonly cfg: Config,
  ) {}

  @Post('auth/request-code')
  @HttpCode(200)
  async requestCode(@Body() body: unknown) {
    return this.auth.residentRequestCode(parse(Email, body).email)
  }

  /** A resident signs up; the answer is the same as asking for a code (they confirm their email next) */
  @Post('auth/sign-up')
  @HttpCode(200)
  async signUp(@Body() body: unknown) {
    const { consent: _consent, ...b } = parse(SignUp, body)
    return this.auth.residentSignUp(b)
  }

  @Post('auth/verify')
  @HttpCode(200)
  async verify(@Body() body: unknown) {
    const b = parse(Verify, body)
    return this.auth.residentVerify(b.email, b.code)
  }

  /** Ends this session only. Who it was is known from the guard, before the token is gone. */
  @Post('auth/sign-out')
  @UseGuards(ResidentGuard)
  @HttpCode(200)
  async signOut(@Req() req: Request) {
    const me = residentOf(req)
    await this.auth.endSession(tokenFrom(req)!)
    await recordSignIn(this.db, { kind: 'resident', id: me.id, name: me.name }, true, { propertyId: me.propertyId })
    return { ok: true }
  }

  /** One row per due day for one household, newest first. Only that household's bins, scans and reports are read. */
  private async pickupDays(propertyId: string, from: string, to: string): Promise<PickupDay[]> {
    const today = localDate(Date.now())
    const due = await dueBetween(this.db, from, to, { propertyId })
    const scans = (
      await this.db.query<{ id: string; scanned_at: string; result: string; reason: string | null }>(
        `select s.id, s.scanned_at, s.result, s.reason from scans s join bins b on b.id = s.bin_id
          where b.property_id = $1 and s.scanned_at >= $2 and s.scanned_at < $3 order by s.scanned_at`,
        [propertyId, startOfLocal(from), new Date(startOfLocal(to).getTime() + 24 * 3600_000)],
      )
    ).rows
    const reports = (
      await this.db.query<{ kind: string; scan_id: string | null; missed_date: string | null }>(
        `select kind, scan_id, missed_date::text as missed_date from reports
          where property_id = $1 and reporter = 'resident' and kind in ('Disputed pickup', 'Missed pickup')`,
        [propertyId],
      )
    ).rows
    const disputedScans = new Set(reports.filter((r) => r.kind === 'Disputed pickup' && r.scan_id).map((r) => r.scan_id!))
    const missedDates = new Set(reports.filter((r) => r.kind === 'Missed pickup' && r.missed_date).map((r) => r.missed_date!))
    const byDay = new Map<string, typeof due>()
    for (const row of due) byDay.set(row.date, [...(byDay.get(row.date) ?? []), row])
    const out: PickupDay[] = []
    for (const date of [...byDay.keys()].sort().reverse()) {
      const rows = byDay.get(date)!
      const dayScans = scans.filter((s) => localDate(s.scanned_at) === date)
      const good = dayScans.filter((s) => s.result !== 'not_collected').at(-1)
      const refused = dayScans.filter((s) => s.result === 'not_collected').at(-1)
      let status: PickupDay['status']
      let scan: (typeof dayScans)[number] | undefined
      if (rows.every((r) => r.status === 'collected')) {
        status = 'collected'
        scan = good
      } else if (refused) {
        status = 'not_collected'
        scan = refused
      } else {
        status = date < today ? 'missed' : 'pending'
      }
      out.push({
        date,
        status,
        scanId: scan?.id ?? null,
        at: scan ? new Date(scan.scanned_at).toISOString() : null,
        reason: status === 'not_collected' ? (scan?.reason ?? null) : null,
        canDispute: status === 'collected' && !!scan && canDispute(date, today),
        canReportMissed: status === 'missed' && canDispute(date, today),
        disputed: !!scan && disputedScans.has(scan.id),
        missedReported: missedDates.has(date),
      })
    }
    return out
  }

  /** Home screen: who, where, the bins, the next pickup and how this month is going */
  @Get('me')
  @UseGuards(ResidentGuard)
  async me(@Req() req: Request) {
    const who = residentOf(req)
    if (!who.propertyId) throw new NotFoundException('No household linked to this account')
    const home = await this.db.one<{ address: string; district: string | null; access_note: string | null; days: number[]; registered_at: string; c_name: string | null; c_code: string | null }>(
      `select p.address, p.district, p.access_note, p.collection_days as days, p.registered_at, c.name as c_name, c.code as c_code
         from properties p left join collectors c on c.id = p.collector_id where p.id = $1 and p.removed_at is null`,
      [who.propertyId],
    )
    if (!home) throw new NotFoundException('No household linked to this account')
    const bins = (
      await this.db.query<{ id: string; code: string; waste_type: string; size: string; state: string | null; printed_at: string | null; delivered_at: string | null; placed_on: 'bin' | 'property' | null }>(
        `select b.id, b.code, b.waste_type, b.size, q.state, q.printed_at, q.delivered_at, q.placed_on
           from bins b left join qr_codes q on q.code = b.qr_code
          where b.property_id = $1 and b.retired_at is null order by b.created_at, b.code`,
        [who.propertyId],
      )
    ).rows
    const today = localDate(Date.now())
    const registered = localDate(home.registered_at)
    const days = await this.pickupDays(who.propertyId, homeFrom(today, registered), today)
    const next = nextPickup(home.days ?? [], today)
    const todayRow = days.find((d) => d.date === today)
    const month = days.filter((d) => d.date >= monthStart(today))
    return {
      resident: { name: who.name, email: who.email, firstName: who.name.trim().split(/\s+/)[0] },
      household: { address: home.address, district: home.district, accessNote: home.access_note },
      collector: collectorShown(home.c_name && home.c_code ? { name: home.c_name, code: home.c_code } : null),
      bins: bins.map((b) => ({
        id: b.id,
        code: b.code,
        wasteType: b.waste_type,
        size: b.size,
        label: labelWords(b.state ? { state: b.state, printed_at: b.printed_at, delivered_at: b.delivered_at, placed_on: b.placed_on } : null),
      })),
      nextPickup: next ? { date: next, collectedAt: next === today && todayRow?.status === 'collected' ? todayRow.at : null } : null,
      month: { done: month.filter((d) => d.status === 'collected').length, due: month.length },
      recent: days.slice(0, 5),
    }
  }

  /** Pickup history, 30 days a page, newest first. `before` is the oldest date already shown. */
  @Get('pickups')
  @UseGuards(ResidentGuard)
  async pickups(@Req() req: Request, @Query() query: unknown) {
    const who = residentOf(req)
    if (!who.propertyId) throw new NotFoundException('No household linked to this account')
    const { before } = parse(Before, query)
    const home = await this.db.one<{ registered_at: string }>('select registered_at from properties where id = $1 and removed_at is null', [who.propertyId])
    if (!home) throw new NotFoundException('No household linked to this account')
    const today = localDate(Date.now())
    const registered = localDate(home.registered_at)
    let end = before ? addDays(before, -1) : today
    if (end > today) end = today
    const start = addDays(end, -(PAGE_DAYS - 1))
    const from = start < registered ? registered : start
    const more = from > registered
    // `next` is always a date the app can send back as `before`, even when this page had no due days
    if (from > end) return { days: [], more: false, next: null }
    return { days: await this.pickupDays(who.propertyId, from, end), more, next: more ? from : null }
  }

  /** A resident reports a problem or disputes a pickup. Safe to retry with the same id. */
  @Post('reports')
  @UseGuards(ResidentGuard)
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2_500_000 } }))
  async report(@Req() req: Request, @Body() body: unknown, @UploadedFile() file?: Express.Multer.File) {
    const who = residentOf(req)
    if (!who.propertyId) throw new NotFoundException('No household linked to this account')
    const b = parse(Report, body)
    const propertyId = who.propertyId
    const existing = await this.db.one<{ resident_id: string | null }>('select resident_id from reports where id = $1', [b.id])
    if (existing) {
      if (existing.resident_id === who.id) return { ok: true, id: b.id }
      throw new ConflictException('That report id is already used.')
    }
    if (file) checkPhoto(file)
    const today = localDate(Date.now())
    const sentToday = await this.db.one<{ n: number }>(`select count(*)::int as n from reports where property_id = $1 and reporter = 'resident' and reported_at >= $2`, [propertyId, startOfLocal(today)])
    if ((sentToday?.n ?? 0) >= RESIDENT_REPORTS_PER_DAY) throw new HttpException('You’ve sent a lot of reports today. Try again tomorrow, or call the office.', 429)

    let binId: string | null = null
    let scanId: string | null = null
    let missedDate: string | null = null
    let subject: string | null = null
    if (b.kind === 'Disputed pickup') {
      const scan = await this.db.one<{ id: string; bin_id: string; collector_id: string; scanned_at: string; result: string }>(
        `select s.id, s.bin_id, s.collector_id, s.scanned_at, s.result from scans s join bins b on b.id = s.bin_id where s.id = $1 and b.property_id = $2`,
        [b.scanId, propertyId],
      )
      if (!scan) throw new NotFoundException('We could not find that pickup.')
      // Any pickup the resident sees as collected (GPS unverified or no label yet included) can be disputed
      if (scan.result === 'not_collected') throw new BadRequestException('Only a pickup marked as collected can be disputed.')
      if (!canDispute(localDate(scan.scanned_at), today)) throw new BadRequestException(TOO_OLD)
      if (await this.db.one(`select 1 from reports where scan_id = $1 and kind = 'Disputed pickup'`, [scan.id])) throw new ConflictException(ALREADY_DISPUTED)
      binId = scan.bin_id
      scanId = scan.id
      subject = scan.collector_id
    } else {
      if (b.binId) {
        if (!(await this.db.one('select 1 from bins where id = $1 and property_id = $2', [b.binId, propertyId]))) throw new NotFoundException('We could not find that bin.')
        binId = b.binId
      }
      if (b.kind === 'Missed pickup' && b.missedDate) {
        if (!canDispute(b.missedDate, today)) throw new BadRequestException(TOO_OLD)
        const day = (await this.pickupDays(propertyId, b.missedDate, b.missedDate)).find((d) => d.date === b.missedDate)
        if (!day || day.status !== 'missed') throw new BadRequestException('That day was not a missed pickup.')
        if (day.missedReported) throw new ConflictException(ALREADY_MISSED)
        missedDate = b.missedDate
      }
      if (b.kind === 'Problem with the collector') {
        // The collector who last scanned here, else the one assigned to the household
        const last = await this.db.one<{ collector_id: string }>(`select s.collector_id from scans s join bins b on b.id = s.bin_id where b.property_id = $1 order by s.scanned_at desc limit 1`, [propertyId])
        const home = await this.db.one<{ collector_id: string | null }>('select collector_id from properties where id = $1', [propertyId])
        subject = last?.collector_id ?? home?.collector_id ?? null
      }
    }

    const home = await this.db.one<{ address: string }>('select address from properties where id = $1', [propertyId])
    try {
      await this.db.tx(async (q) => {
        await q.query(
          `insert into reports (id, kind, bin_id, property_id, lat, lng, note, reported_at, reporter, resident_id, subject_collector_id, scan_id, missed_date)
           values ($1, $2, $3, $4, $5, $6, $7, now(), 'resident', $8, $9, $10, $11)`,
          [b.id, b.kind, binId, propertyId, b.lat ?? null, b.lng ?? null, b.note || null, who.id, subject, scanId, missedDate],
        )
        if (file) await savePhoto(this.cfg, q, { id: randomUUID(), ownerType: 'report', ownerId: b.id, file })
        const dispute = b.kind === 'Disputed pickup'
        await addEvent(q, dispute ? 'dispute' : 'resident_report', dispute ? 'Pickup disputed by a resident' : `${b.kind} reported by a resident`, { detail: `${who.name} · ${home?.address ?? ''}`, link: `/reports/${b.id}` })
      })
    } catch (e: any) {
      // Two taps at once: the database's own one-dispute-per-pickup rule decides
      if (e?.code === '23505') throw new ConflictException(b.kind === 'Disputed pickup' ? ALREADY_DISPUTED : 'That report id is already used.')
      throw e
    }
    await writeAudit(this.db, {
      actorKind: 'resident',
      actorId: who.id,
      actorName: 'Resident',
      action: 'resident.report',
      entity: 'report',
      entityId: b.id,
      summary: b.kind === 'Disputed pickup' ? 'Disputed a pickup' : `Reported: ${b.kind}`,
    })
    return { ok: true, id: b.id }
  }

  /** The resident's own reports, newest first, with the office's replies and photo ids */
  @Get('reports')
  @UseGuards(ResidentGuard)
  async reports(@Req() req: Request) {
    const who = residentOf(req)
    const rows = (
      await this.db.query<{ id: string; kind: string; note: string | null; status: string; reported_at: string; resolution: string | null; missed_date: string | null; scanned_at: string | null }>(
        `select r.id, r.kind, r.note, r.status, r.reported_at, r.resolution, r.missed_date::text as missed_date, s.scanned_at
           from reports r left join scans s on s.id = r.scan_id
          where r.resident_id = $1 order by r.reported_at desc, r.id`,
        [who.id],
      )
    ).rows
    const ids = rows.map((r) => r.id)
    const photos = ids.length ? (await this.db.query<{ id: string; owner_id: string }>(`select id, owner_id from photos where owner_type = 'report' and owner_id = any($1::uuid[]) order by taken_at, received_at, id`, [ids])).rows : []
    const replies = ids.length ? (await this.db.query<{ report_id: string; at: string; body: string }>(`select report_id, at, body from report_replies where report_id = any($1::uuid[]) order by at, id`, [ids])).rows : []
    return {
      reports: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        kindWords: KIND_WORDS[r.kind] ?? r.kind,
        note: r.note,
        status: r.status,
        reported_at: r.reported_at,
        resolution: r.resolution,
        missed_date: r.missed_date,
        scan_date: r.scanned_at ? localDate(r.scanned_at) : null,
        photos: photos.filter((p) => p.owner_id === r.id).map((p) => p.id),
        replies: replies.filter((x) => x.report_id === r.id).map((x) => ({ at: x.at, body: x.body })),
      })),
    }
  }

  /** A photo from one of this resident's own reports */
  @Get('photos/:id')
  @UseGuards(ResidentGuard)
  async photo(@Req() req: Request, @Param('id') id: string, @Res() res: Response) {
    const who = residentOf(req)
    if (!z.string().uuid().safeParse(id).success) throw new NotFoundException()
    const p = await this.db.one<{ path: string; mime: string }>(
      `select ph.path, ph.mime from photos ph join reports r on r.id = ph.owner_id where ph.id = $1 and ph.owner_type = 'report' and r.resident_id = $2`,
      [id, who.id],
    )
    if (!p) throw new NotFoundException()
    res.setHeader('Content-Type', p.mime)
    res.setHeader('Cache-Control', 'private, max-age=86400')
    createReadStream(join(this.cfg.storageDir, p.path))
      .on('error', () => res.status(404).end())
      .pipe(res)
  }

  /* ---------------- the resident's own profile picture ---------------- */
  @Get('me/picture')
  @UseGuards(ResidentGuard)
  async myPicture(@Req() req: Request, @Res() res: Response) {
    const p = await this.db.one<{ path: string; mime: string }>(`select path, mime from photos where owner_type = 'resident_face' and owner_id = $1`, [residentOf(req).id])
    if (!p) throw new NotFoundException()
    res.setHeader('Content-Type', p.mime)
    res.setHeader('Cache-Control', 'private, max-age=86400')
    createReadStream(join(this.cfg.storageDir, p.path))
      .on('error', () => res.status(404).end())
      .pipe(res)
  }

  @Post('me/picture')
  @HttpCode(200)
  @UseGuards(ResidentGuard)
  @UseInterceptors(PictureUpload())
  async setPicture(@Req() req: Request, @UploadedFile() file?: Express.Multer.File) {
    return { ok: true, id: await setFace(this.cfg, this.db, 'resident', residentOf(req).id, file) }
  }

  @Delete('me/picture')
  @UseGuards(ResidentGuard)
  async removePicture(@Req() req: Request) {
    await removeFace(this.cfg, this.db, 'resident', residentOf(req).id)
    return { ok: true }
  }
}
