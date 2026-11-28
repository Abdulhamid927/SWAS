/* ------------------------------------------------------------------
   The residents' app API. Sign in with an emailed code; the token is
   sent as "Authorization: Bearer <token>" (like the collector app).
------------------------------------------------------------------- */
import { Body, Controller, Get, HttpCode, Inject, NotFoundException, Post, Query, Req, UseGuards } from '@nestjs/common'
import type { Request } from 'express'
import { z } from 'zod'
import { AuthService, ResidentGuard, residentOf, tokenFrom } from '../auth'
import { Db } from '../db'
import { NewBin } from '../households'
import { localDate, parse, startOfLocal } from '../lib'
import { canDispute, collectorShown, homeFrom, labelWords, monthStart, nextPickup } from '../residents'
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
}
