/* ------------------------------------------------------------------
   The collector app's API (used by the phone app, not the dashboard).
   Sign in → download what's needed for the day → work offline →
   send everything back with /app/sync → upload photos last.
------------------------------------------------------------------- */
import { Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Post, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import type { Request, Response } from 'express'
import { createReadStream } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { AuthService, CollectorGuard, collectorOf, tokenFrom, type CollectorUser } from '../auth'
import { Config } from '../config'
import { Db } from '../db'
import { writeAudit } from '../audit'
import { PictureUpload, removeFace, setFace } from '../faces'
import { checkPhoto, savePhoto } from '../photos'
import { recordSignIn } from '../signins'
import { localDate, parse, startOfLocal } from '../lib'
import { later, pushAfterPosition, pushAfterScans } from '../push'
import { NO_LABEL_REASON, SyncBody, runSync } from '../sync'
import { DISPUTE_UPHELD } from '../residents'

const Email = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200) })
const SignUp = Email.extend({ name: z.string().trim().min(2, 'Enter your full name').max(100), phone: z.string().trim().min(7, 'Enter your phone number').max(20) })
const Position = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100000).nullable().optional(), at: z.string().optional() })
const Verify = Email.extend({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') })
const PhotoMeta = z.object({ id: z.string().uuid(), ownerType: z.enum(['property', 'bin', 'report', 'report_after']), ownerId: z.string().uuid(), takenAt: z.string().optional() })
const OWNER_TABLE = { property: 'properties', bin: 'bins', report: 'reports', report_after: 'reports' } as const

@Controller('app')
export class AppController {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(Config) private readonly cfg: Config,
  ) {}

  /** New collector creates an account: emails a code to confirm the email, then an admin approves them */
  @Post('auth/sign-up')
  @HttpCode(200)
  async signUp(@Body() body: unknown) {
    return this.auth.signUp(parse(SignUp, body))
  }

  /** Step 1: email a 6-digit code (to collectors an admin added or approved) */
  @Post('auth/request-code')
  @HttpCode(200)
  async requestCode(@Body() body: unknown) {
    return this.auth.requestCode(parse(Email, body).email)
  }

  /** Step 2: check the code and sign in */
  @Post('auth/verify')
  @HttpCode(200)
  async verify(@Body() body: unknown) {
    const b = parse(Verify, body)
    return this.auth.verifyCode(b.email, b.code)
  }

  @Get('me')
  @UseGuards(CollectorGuard)
  me(@Req() req: Request) {
    return { collector: collectorOf(req) }
  }

  @Post('auth/logout')
  @HttpCode(200)
  async logout(@Req() req: Request) {
    const t = tokenFrom(req)
    // Who it was, before the session is gone (nobody: nothing to record)
    const who = t ? ((await this.auth.resolve(t, 'collector')) as CollectorUser | null) : null
    if (t) await this.auth.endSession(t)
    if (who) await recordSignIn(this.db, { kind: 'collector', id: who.id, name: who.name }, true, { detail: who.code })
    return { ok: true }
  }

  /** Everything the phone needs to work offline today. No resident names or phone numbers: the field work doesn't need them. */
  @Get('bootstrap')
  @UseGuards(CollectorGuard)
  async bootstrap(@Req() req: Request) {
    const me = collectorOf(req)
    await this.db.query('update collectors set last_seen_at = now() where id = $1', [me.id])
    const areas = (await this.db.query('select id, name, polygon from areas order by name')).rows
    const households = (await this.db.query('select id, address, district, lat, lng, area_id, collection_days, collector_id, access_note from properties where removed_at is null')).rows
    const bins = (
      await this.db.query(
        `select b.id, b.code, b.property_id, b.waste_type, b.size, b.qr_code, b.lat, b.lng, b.gps_locked_at is not null as gps_locked,
                (select max(s.scanned_at) from scans s where s.bin_id = b.id and s.result <> 'not_collected') as last_collected,
                -- the label: handed over or put up yet, where (on the bin, or the gate/wall), and whether it has been scanned at the bin
                q.delivered_at is not null as label_delivered, q.placed_on,
                exists (select 1 from scans s where s.bin_id = b.id and s.result <> 'not_collected' and s.reason is distinct from '${NO_LABEL_REASON}' and s.scanned_at >= coalesce(q.linked_at, b.created_at)) as first_scan_done
           from bins b left join qr_codes q on q.code = b.qr_code where b.retired_at is null`,
      )
    ).rows
    const openReports = (await this.db.query(`select id, kind, bin_id, property_id, lat, lng, note, reported_at from reports where status = 'open' and reporter = 'collector'`)).rows
    // Office jobs sent to me: the address and what to do, never the resident's name, phone or note
    const jobs = (
      await this.db.query(
        `select r.id, r.kind, r.bin_id, b.code as bin_code, p.address, r.job_instruction as instruction, r.job_sent_at as sent_at
           from reports r left join bins b on b.id = r.bin_id left join properties p on p.id = coalesce(r.property_id, b.property_id)
          where r.job_collector_id = $1 and r.job_done_at is null and r.status <> 'resolved' order by r.job_sent_at`,
        [me.id],
      )
    ).rows
    // Today's pickups by anyone, so a stop another collector covered shows as done
    const todayScans = (
      await this.db.query(
        `select s.id, s.bin_id, s.result,
               -- an upheld dispute writes the office's note here; the collector only sees that the office corrected it
               case when starts_with(coalesce(s.reason, ''), $3) then 'Corrected by the office' else s.reason end as reason, s.scanned_at, s.distance_m, s.collector_id = $2 as mine
           from scans s where s.scanned_at >= $1 order by s.scanned_at`,
        [startOfLocal(localDate(Date.now())), me.id, DISPUTE_UPHELD],
      )
    ).rows
    // My correction requests from the last 30 days, so the phone can show what the admin decided
    const myCorrections = (
      await this.db.query(
        `select id, status, decision_note, decided_at from corrections where collector_id = $1 and created_at > now() - interval '30 days' order by created_at desc limit 100`,
        [me.id],
      )
    ).rows
    return { me, today: localDate(Date.now()), serverTime: new Date().toISOString(), areas, households, bins, openReports, jobs, todayScans, myCorrections, rules: { verifyRadiusM: this.cfg.verifyRadiusM, duplicateRadiusM: this.cfg.duplicateRadiusM } }
  }

  /** My own pickups for the Activity filter (Today, last 7 days, last 30 days). Addresses only, no resident details. */
  @Get('history')
  @UseGuards(CollectorGuard)
  async history(@Req() req: Request, @Query('days') daysQ?: string) {
    const me = collectorOf(req)
    const days = daysQ === '30' ? 30 : daysQ === '7' ? 7 : 1
    // From the start of the Abuja day (days - 1) days ago, so "7 days" is today plus the 6 days before
    const today = localDate(Date.now())
    const from = new Date(startOfLocal(today).getTime() - (days - 1) * 86400_000) // Abuja has no daylight saving
    const scans = (
      await this.db.query(
        `select s.id, s.bin_id, b.property_id, p.address, s.result,
               case when starts_with(coalesce(s.reason, ''), $3) then 'Corrected by the office' else s.reason end as reason, s.scanned_at, s.distance_m
           from scans s left join bins b on b.id = s.bin_id left join properties p on p.id = b.property_id
          where s.collector_id = $1 and s.scanned_at >= $2 order by s.scanned_at desc limit 2000`,
        [me.id, from, DISPUTE_UPHELD],
      )
    ).rows
    return { today, from: localDate(from), days, scans }
  }

  @Post('sync')
  @HttpCode(200)
  @UseGuards(CollectorGuard)
  async sync(@Req() req: Request, @Body() body: unknown) {
    const me = collectorOf(req)
    const r = await runSync(this.db, this.cfg, me, parse(SyncBody, body))
    const a = r.accepted
    later('sync', pushAfterScans(this.db, me, a.scans))
    const parts = [[a.properties.length, 'household'], [a.bins.length, 'bin'], [a.scans.length, 'scan'], [a.reports.length, 'report'], [a.resolutions.length, 'report closed'], [a.jobsDone.length, 'office job done'], [a.corrections.length, 'correction']]
      .filter(([n]) => (n as number) > 0)
      .map(([n, w]) => `${n} ${w}${n === 1 || String(w).endsWith('closed') || String(w).endsWith('done') ? '' : 's'}`)
    if (parts.length) {
      await writeAudit(this.db, {
        actorKind: 'collector',
        actorId: me.id,
        actorName: `${me.name} (${me.code})`,
        action: 'collector.sync',
        entity: 'sync',
        summary: `Phone sent ${parts.join(', ')}${r.rejected.length ? `; ${r.rejected.length} refused` : ''}`,
        after: { households: a.properties.length, residents: a.residents.length, bins: a.bins.length, scans: a.scans.length, reports: a.reports.length, closed: a.resolutions.length, jobsDone: a.jobsDone.length, corrections: a.corrections.length, refused: r.rejected.length },
      }).catch((e) => console.error('AUDIT LOG WRITE FAILED', 'collector.sync', e))
    }
    return r
  }

  /** One photo at a time, after the records it belongs to have synced. Safe to retry. */
  @Post('photos')
  @HttpCode(200)
  @UseGuards(CollectorGuard)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2_500_000 } }))
  async photo(@Req() req: Request, @Body() body: unknown, @UploadedFile() file?: Express.Multer.File) {
    const me = collectorOf(req)
    const m = parse(PhotoMeta, body)
    if (await this.db.one('select 1 from photos where id = $1', [m.id])) return { ok: true, already: true }
    checkPhoto(file)
    if (!(await this.db.one(`select 1 from ${OWNER_TABLE[m.ownerType]} where id = $1`, [m.ownerId]))) throw new ConflictException('owner_not_synced: send the record first, then the photo')
    // A report photo only from the collector who made the report, or the one the office sent it to as a job
    if ((m.ownerType === 'report' || m.ownerType === 'report_after') && !(await this.db.one('select 1 from reports where id = $1 and (collector_id = $2 or job_collector_id = $2)', [m.ownerId, me.id])))
      throw new ForbiddenException({ code: 'not_yours', message: 'This report isn’t yours, so you can’t add a photo to it.' })
    await savePhoto(this.cfg, this.db, { ...m, file })
    return { ok: true }
  }

  /* ---------------- the collector's own profile picture ---------------- */
  @Get('picture')
  @UseGuards(CollectorGuard)
  async myPicture(@Req() req: Request, @Res() res: Response) {
    const p = await this.db.one<{ path: string; mime: string }>(`select path, mime from photos where owner_type = 'collector_face' and owner_id = $1`, [collectorOf(req).id])
    if (!p) throw new NotFoundException()
    res.setHeader('Content-Type', p.mime)
    res.setHeader('Cache-Control', 'private, no-store')
    createReadStream(join(this.cfg.storageDir, p.path))
      .on('error', () => res.status(404).end())
      .pipe(res)
  }

  @Post('picture')
  @HttpCode(200)
  @UseGuards(CollectorGuard)
  @UseInterceptors(PictureUpload())
  async setPicture(@Req() req: Request, @UploadedFile() file?: Express.Multer.File) {
    return { ok: true, id: await setFace(this.cfg, this.db, 'collector', collectorOf(req).id, file) }
  }

  @Delete('picture')
  @UseGuards(CollectorGuard)
  async removePicture(@Req() req: Request) {
    await removeFace(this.cfg, this.db, 'collector', collectorOf(req).id)
    return { ok: true }
  }

  /** Where the phone is, sent every half minute or so while the app is open, so admins can follow rounds on the dashboard map */
  @Post('position')
  @HttpCode(200)
  @UseGuards(CollectorGuard)
  async position(@Req() req: Request, @Body() body: unknown) {
    const me = collectorOf(req)
    const p = parse(Position, body)
    const at = p.at && !Number.isNaN(Date.parse(p.at)) ? new Date(Math.min(Date.parse(p.at), Date.now())) : new Date()
    // Ignore points closer than 10 seconds apart: one is plenty
    const last = await this.db.one<{ at: string }>('select at from positions where collector_id = $1 order by at desc limit 1', [me.id])
    if (last && Math.abs(at.getTime() - new Date(last.at).getTime()) < 10_000) return { ok: true, skipped: true }
    await this.db.query('insert into positions (collector_id, at, lat, lng, accuracy) values ($1, $2, $3, $4, $5)', [me.id, at, p.lat, p.lng, p.accuracy ?? null])
    await this.db.query('update collectors set last_seen_at = now() where id = $1', [me.id])
    later('position', pushAfterPosition(this.db, me, [p.lat, p.lng]))
    return { ok: true }
  }
}
