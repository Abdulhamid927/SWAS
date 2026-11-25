/* Admin: the collections log (every scan in the pilot), missed pickups, and the pilot summary for AEPB */
import { Controller, Get, Inject, Query, Res, UseGuards } from '@nestjs/common'
import type { Response } from 'express'
import { z } from 'zod'
import { AdminGuard } from '../auth'
import { Db } from '../db'
import { datesBetween, localDate, parse, startOfLocal, toCsv } from '../lib'
import { dueBetween } from '../schedule'

const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD')
const LogQuery = z.object({
  from: DateStr.optional(),
  to: DateStr.optional(),
  collector: z.string().uuid().optional(),
  result: z.enum(['collected', 'unverified', 'not_collected']).optional(),
  q: z.string().max(100).optional(),
  format: z.enum(['json', 'csv']).optional(),
  limit: z.coerce.number().int().min(1).max(5000).optional(),
  offset: z.coerce.number().int().min(0).optional(),
})
const Range = z.object({ from: DateStr.optional(), to: DateStr.optional() })

/** Default range: the last 30 days, ending today (Abuja time) */
function range(from?: string, to?: string) {
  const today = localDate(Date.now())
  const t = to ?? today
  const f = from ?? localDate(startOfLocal(t).getTime() - 29 * 24 * 3600_000)
  return { from: f, to: t }
}

@Controller('api')
@UseGuards(AdminGuard)
export class CollectionsController {
  constructor(@Inject(Db) private readonly db: Db) {}

  /** Every scan: who, when, which bin, how far from the bin, verified or not */
  @Get('collections')
  async log(@Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const qy = parse(LogQuery, query)
    const { from, to } = range(qy.from, qy.to)
    const params: unknown[] = [startOfLocal(from), new Date(startOfLocal(to).getTime() + 24 * 3600_000)]
    let where = 's.scanned_at >= $1 and s.scanned_at < $2'
    if (qy.collector) where += ` and s.collector_id = $${params.push(qy.collector)}`
    if (qy.result) where += ` and s.result = $${params.push(qy.result)}`
    if (qy.q?.trim()) where += ` and (lower(b.code) like $${params.push(`%${qy.q.trim().toLowerCase()}%`)} or lower(p.address) like $${params.length} or lower(b.qr_code) like $${params.length})`
    const total = (await this.db.one<{ n: number }>(`select count(*)::int as n from scans s join bins b on b.id = s.bin_id join properties p on p.id = b.property_id where ${where}`, params))!.n
    const csv = qy.format === 'csv'
    const limit = csv ? 100000 : (qy.limit ?? 100)
    const rows = (
      await this.db.query(
        `select s.id, s.scanned_at, s.received_at, s.result, s.distance_m, s.accuracy, s.reason, s.lat, s.lng,
                b.id as bin_id, b.code as bin_code, b.qr_code, p.id as property_id, p.address, a.name as area_name,
                c.id as collector_id, c.name as collector_name, c.code as collector_code
           from scans s join bins b on b.id = s.bin_id join properties p on p.id = b.property_id
           left join areas a on a.id = p.area_id join collectors c on c.id = s.collector_id
          where ${where} order by s.scanned_at desc limit ${limit} offset ${csv ? 0 : (qy.offset ?? 0)}`,
        params,
      )
    ).rows
    if (!csv) return { from, to, total, scans: rows }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="swas-collections-${from}-to-${to}.csv"`)
    const label = { collected: 'Collected (GPS verified)', unverified: 'Collected (GPS unverified)', not_collected: "Couldn't collect" } as Record<string, string>
    return toCsv([
      ['Scanned at', 'Received at', 'Result', 'Distance from bin (m)', 'GPS accuracy (m)', 'Reason', 'Bin', 'QR code', 'Address', 'Area', 'Collector', 'Collector ID'],
      ...rows.map((r: any) => [new Date(r.scanned_at).toISOString(), new Date(r.received_at).toISOString(), label[r.result], r.distance_m, r.accuracy, r.reason, r.bin_code, r.qr_code, r.address, r.area_name, r.collector_name, r.collector_code]),
    ])
  }

  /** Every bin due in a range with its status (collected, missed, or still pending today) */
  @Get('due')
  async due(@Query() query: unknown) {
    const qy = parse(Range, query)
    const today = localDate(Date.now())
    const { from, to } = { from: qy.from ?? today, to: qy.to ?? qy.from ?? today }
    return { from, to, due: await dueBetween(this.db, from, to) }
  }

  /** Bins that were due and not collected */
  @Get('missed')
  async missed(@Query() query: unknown) {
    const qy = parse(Range, query)
    const { from, to } = range(qy.from, qy.to)
    const rows = await dueBetween(this.db, from, to)
    return { from, to, missed: rows.filter((r) => r.status === 'missed').reverse() }
  }

  /** The numbers for the AEPB pilot report, for any date range, with a day-by-day series */
  @Get('summary')
  async summary(@Query() query: unknown) {
    const qy = parse(Range, query)
    const { from, to } = range(qy.from, qy.to)
    const start = startOfLocal(from)
    const end = new Date(startOfLocal(to).getTime() + 24 * 3600_000)
    const n = async (sql: string, p: unknown[] = []) => (await this.db.one<{ n: number }>(sql, p))!.n

    const due = await dueBetween(this.db, from, to)
    const dueClosed = due.filter((d) => d.status !== 'pending')
    const collectedDue = dueClosed.filter((d) => d.status === 'collected').length

    const scans = (await this.db.query<{ result: string; n: number }>('select result, count(*)::int as n from scans where scanned_at >= $1 and scanned_at < $2 group by result', [start, end])).rows
    const scanN = (r: string) => scans.find((s) => s.result === r)?.n ?? 0
    const verified = scanN('collected')
    const unverified = scanN('unverified')

    const reports = (
      await this.db.query<{ kind: string; total: number; resolved: number; avg_hours: number | null }>(
        `select kind, count(*)::int as total, count(*) filter (where status = 'resolved')::int as resolved,
                avg(extract(epoch from (resolved_at - reported_at)) / 3600) filter (where status = 'resolved') as avg_hours
           from reports where reported_at >= $1 and reported_at < $2 group by kind order by kind`,
        [start, end],
      )
    ).rows

    const registeredByDay = (await this.db.query<{ at: string }>('select registered_at as at from properties where removed_at is null and registered_at >= $1 and registered_at < $2', [start, end])).rows
    const series = datesBetween(from, to).map((date) => {
      const d = due.filter((x) => x.date === date)
      return {
        date,
        due: d.length,
        collected: d.filter((x) => x.status === 'collected').length,
        missed: d.filter((x) => x.status === 'missed').length,
        registered: registeredByDay.filter((r) => localDate(r.at) === date).length,
      }
    })

    const perCollector = (
      await this.db.query(
        `select c.id, c.name, c.code,
                (select count(*)::int from properties p where p.registered_by = c.id and p.registered_at >= $1 and p.registered_at < $2) as households,
                (select count(*)::int from scans s where s.collector_id = c.id and s.scanned_at >= $1 and s.scanned_at < $2 and s.result = 'collected') as verified,
                (select count(*)::int from scans s where s.collector_id = c.id and s.scanned_at >= $1 and s.scanned_at < $2 and s.result = 'unverified') as unverified,
                (select count(*)::int from reports r where r.collector_id = c.id and r.reported_at >= $1 and r.reported_at < $2) as reports
           from collectors c order by c.code`,
        [start, end],
      )
    ).rows

    return {
      from,
      to,
      generatedAt: new Date().toISOString(),
      totals: {
        households: await n('select count(*)::int as n from properties where removed_at is null'),
        residentsWithConsent: await n('select count(*)::int as n from residents where consent and erased_at is null'),
        bins: await n('select count(*)::int as n from bins where retired_at is null'),
        collectorsActive: await n('select count(*)::int as n from collectors where active'),
        householdsRegisteredInRange: registeredByDay.length,
        householdsInAnArea: await n('select count(*)::int as n from properties where removed_at is null and area_id is not null'),
      },
      collection: {
        due: dueClosed.length,
        collected: collectedDue,
        missed: dueClosed.length - collectedDue,
        rate: dueClosed.length ? collectedDue / dueClosed.length : null,
        scansVerified: verified,
        scansUnverified: unverified,
        couldNotCollect: scanN('not_collected'),
        verifiedRate: verified + unverified ? verified / (verified + unverified) : null,
      },
      reports: {
        total: reports.reduce((s, r) => s + r.total, 0),
        resolved: reports.reduce((s, r) => s + r.resolved, 0),
        byKind: reports.map((r) => ({ ...r, avg_hours: r.avg_hours == null ? null : Math.round(Number(r.avg_hours) * 10) / 10 })),
      },
      perCollector,
      series,
    }
  }
}
