/* ------------------------------------------------------------------
   Admin: contractors, the companies collectors work for. Each collector
   belongs to at most one. A contractor's scorecard adds up its
   collectors' work for a date range:
   - pickups due on its collectors' rounds, collected and missed
     (a household counts for the contractor whose collector has it on
     their round now)
   - scans verified by GPS, reports sent and how fast they were closed
   Contractors don't sign in; admins download the scorecard for them.
------------------------------------------------------------------- */
import { Body, ConflictException, Controller, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common'
import type { Response } from 'express'
import { z } from 'zod'
import { AdminGuard } from '../auth'
import { Db } from '../db'
import { datesBetween, localDate, parse, startOfLocal, toCsv } from '../lib'
import { dueBetween } from '../schedule'

const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD')
const Range = z.object({ from: DateStr.optional(), to: DateStr.optional(), format: z.enum(['csv']).optional() })
const Id = z.string().uuid()
const opt = (s: z.ZodString) => z.union([s, z.literal('')]).optional().nullable()
const NewContractor = z.object({
  name: z.string().trim().min(2).max(100),
  contactName: opt(z.string().trim().min(2).max(100)),
  phone: opt(z.string().trim().min(7).max(20)),
  email: opt(z.string().trim().toLowerCase().email().max(200)),
  notes: opt(z.string().trim().max(500)),
})
const EditContractor = NewContractor.partial()

/** Default range: the last 30 days, ending today (Abuja time) */
function range(from?: string, to?: string) {
  const t = to ?? localDate(Date.now())
  return { from: from ?? localDate(startOfLocal(t).getTime() - 29 * 24 * 3600_000), to: t }
}

interface CollectorStats {
  id: string
  code: string
  name: string
  active: boolean
  contractor_id: string | null
  last_sync_at: string | null
  households: number
  bins: number
  registered: number
  verified: number
  unverified: number
  not_collected: number
  reports: number
  reports_resolved: number
  resolve_hours: number
  upheld_disputes: number
  resident_complaints: number
  due: number
  collected: number
  missed: number
}

export interface Scorecard {
  collectors: number
  households: number
  bins: number
  registered: number
  due: number
  collected: number
  missed: number
  /** Collected ÷ due (days that are over) */
  rate: number | null
  verified: number
  unverified: number
  notCollected: number
  /** Scans within range of the bin ÷ all pickup scans */
  verifiedRate: number | null
  reports: number
  reportsResolved: number
  avgResolveHours: number | null
  /** Residents' disputes the office upheld against these collectors (counts only) */
  upheldDisputes: number
  /** Residents' complaints about these collectors (counts only) */
  residentComplaints: number
}

/** Each approved collector's work in the range */
async function collectorStats(db: Db, from: string, to: string): Promise<CollectorStats[]> {
  const start = startOfLocal(from)
  const end = new Date(startOfLocal(to).getTime() + 24 * 3600_000)
  const rows = (
    await db.query<CollectorStats>(
      `select c.id, c.code, c.name, c.active, c.contractor_id, c.last_sync_at,
              (select count(*)::int from properties p where p.collector_id = c.id and p.removed_at is null) as households,
              (select count(*)::int from bins b join properties p on p.id = b.property_id where p.collector_id = c.id and p.removed_at is null and b.retired_at is null) as bins,
              (select count(*)::int from properties p where p.registered_by = c.id and p.registered_at >= $1 and p.registered_at < $2) as registered,
              (select count(*)::int from scans s where s.collector_id = c.id and s.scanned_at >= $1 and s.scanned_at < $2 and s.result = 'collected') as verified,
              (select count(*)::int from scans s where s.collector_id = c.id and s.scanned_at >= $1 and s.scanned_at < $2 and s.result = 'unverified') as unverified,
              (select count(*)::int from scans s where s.collector_id = c.id and s.scanned_at >= $1 and s.scanned_at < $2 and s.result = 'not_collected') as not_collected,
              (select count(*)::int from reports r where r.collector_id = c.id and r.reporter = 'collector' and r.reported_at >= $1 and r.reported_at < $2) as reports,
              (select count(*)::int from reports r where r.collector_id = c.id and r.reporter = 'collector' and r.reported_at >= $1 and r.reported_at < $2 and r.status = 'resolved') as reports_resolved,
              (select coalesce(sum(extract(epoch from (r.resolved_at - r.reported_at)) / 3600), 0)::float from reports r
                where r.collector_id = c.id and r.reporter = 'collector' and r.reported_at >= $1 and r.reported_at < $2 and r.status = 'resolved') as resolve_hours,
              (select count(*)::int from reports r where r.subject_collector_id = c.id and r.dispute_decision = 'not_happened' and r.reported_at >= $1 and r.reported_at < $2) as upheld_disputes,
              (select count(*)::int from reports r where r.subject_collector_id = c.id and r.kind = 'Problem with the collector' and r.reported_at >= $1 and r.reported_at < $2) as resident_complaints
         from collectors c where c.status = 'approved' order by c.code`,
      [start, end],
    )
  ).rows
  const due = (await dueBetween(db, from, to)).filter((d) => d.status !== 'pending')
  const by = new Map(rows.map((r) => [r.id, Object.assign(r, { due: 0, collected: 0, missed: 0 })]))
  for (const d of due) {
    const c = d.collector_id ? by.get(d.collector_id) : undefined
    if (!c) continue
    c.due++
    if (d.status === 'collected') c.collected++
    else c.missed++
  }
  return rows
}

function scorecard(rows: CollectorStats[]): Scorecard {
  const sum = (k: keyof CollectorStats) => rows.reduce((s, r) => s + Number(r[k] ?? 0), 0)
  const due = sum('due')
  const collected = sum('collected')
  const verified = sum('verified')
  const unverified = sum('unverified')
  const resolved = sum('reports_resolved')
  return {
    collectors: rows.filter((r) => r.active).length,
    households: sum('households'),
    bins: sum('bins'),
    registered: sum('registered'),
    due,
    collected,
    missed: sum('missed'),
    rate: due ? collected / due : null,
    verified,
    unverified,
    notCollected: sum('not_collected'),
    verifiedRate: verified + unverified ? verified / (verified + unverified) : null,
    reports: sum('reports'),
    reportsResolved: resolved,
    upheldDisputes: sum('upheld_disputes'),
    residentComplaints: sum('resident_complaints'),
    avgResolveHours: resolved ? Math.round((sum('resolve_hours') / resolved) * 10) / 10 : null,
  }
}

const pct = (v: number | null) => (v == null ? '' : `${Math.round(v * 100)}%`)
const SCORE_HEAD = ['Collectors working', 'Households on their rounds', 'Bins', 'Households registered', 'Pickups due', 'Collected', 'Missed', 'Collection rate', 'Scans verified by GPS', 'Scans GPS unverified', 'Couldn’t collect', 'Verified rate', 'Reports sent', 'Reports closed', 'Average hours to close a report', 'Upheld disputes', 'Resident complaints']
const scoreCells = (s: Scorecard) => [s.collectors, s.households, s.bins, s.registered, s.due, s.collected, s.missed, pct(s.rate), s.verified, s.unverified, s.notCollected, pct(s.verifiedRate), s.reports, s.reportsResolved, s.avgResolveHours ?? '', s.upheldDisputes, s.residentComplaints]
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'contractor'

@Controller('api/contractors')
@UseGuards(AdminGuard)
export class ContractorsController {
  constructor(@Inject(Db) private readonly db: Db) {}

  /** Every contractor with its scorecard for the range, plus collectors who belong to none */
  @Get()
  async list(@Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const q = parse(Range, query)
    const { from, to } = range(q.from, q.to)
    const contractors = (await this.db.query('select id, name, contact_name, phone, email, notes, active, created_at from contractors order by active desc, lower(name)')).rows
    const stats = await collectorStats(this.db, from, to)
    const out = contractors.map((c: any) => ({ ...c, stats: scorecard(stats.filter((s) => s.contractor_id === c.id)) }))
    const unassigned = scorecard(stats.filter((s) => !s.contractor_id))
    if (q.format !== 'csv') return { from, to, contractors: out, unassigned }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="swas-contractors-${from}-to-${to}.csv"`)
    return toCsv([
      ['Contractor', 'Status', ...SCORE_HEAD],
      ...out.map((c: any) => [c.name, c.active ? 'Active' : 'Switched off', ...scoreCells(c.stats)]),
      ...(stats.some((s) => !s.contractor_id) ? [['No contractor', '', ...scoreCells(unassigned)]] : []),
      [],
      [`SWAS scorecard, ${from} to ${to} (Abuja time). Pickups count for the contractor whose collector has the household on their round now.`],
    ])
  }

  /** One contractor: scorecard, each collector's numbers, and day by day */
  @Get(':id')
  async detail(@Param('id') id: string, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    parse(Id, id)
    const q = parse(Range, query)
    const { from, to } = range(q.from, q.to)
    const contractor = await this.db.one('select id, name, contact_name, phone, email, notes, active, created_at from contractors where id = $1', [id])
    if (!contractor) throw new NotFoundException('Contractor not found.')
    const rows = (await collectorStats(this.db, from, to)).filter((s) => s.contractor_id === id)
    const stats = scorecard(rows)
    const collectors = rows.map((r) => ({ ...r, stats: scorecard([{ ...r, active: true }]) }))
    const mine = new Set(rows.map((r) => r.id))
    const due = (await dueBetween(this.db, from, to)).filter((d) => d.collector_id && mine.has(d.collector_id))
    const series = datesBetween(from, to).map((date) => {
      const d = due.filter((x) => x.date === date)
      return { date, due: d.filter((x) => x.status !== 'pending').length, collected: d.filter((x) => x.status === 'collected').length, missed: d.filter((x) => x.status === 'missed').length }
    })
    if (q.format !== 'csv') return { from, to, contractor, stats, collectors, series }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="swas-scorecard-${slug(contractor.name)}-${from}-to-${to}.csv"`)
    return toCsv([
      [`Scorecard: ${contractor.name}`],
      [`${from} to ${to} (Abuja time)`],
      [],
      ['', ...SCORE_HEAD],
      ['All collectors', ...scoreCells(stats)],
      ...collectors.map((c) => [`${c.name} (${c.code})${c.active ? '' : ', switched off'}`, ...scoreCells(c.stats).map((v, i) => (i === 0 ? '' : v))]),
      [],
      ['Day', 'Pickups due', 'Collected', 'Missed'],
      ...series.map((s) => [s.date, s.due, s.collected, s.missed]),
      [],
      ['Pickups count for the contractor whose collector has the household on their round now. Generated by SWAS on ' + new Date().toISOString().slice(0, 10) + '.'],
    ])
  }

  @Post()
  async create(@Body() body: unknown) {
    const b = parse(NewContractor, body)
    if (await this.db.one('select 1 from contractors where lower(name) = lower($1)', [b.name])) throw new ConflictException('A contractor with that name already exists.')
    const c = await this.db.one(
      'insert into contractors (name, contact_name, phone, email, notes) values ($1, $2, $3, $4, $5) returning id, name, contact_name, phone, email, notes, active',
      [b.name, b.contactName || null, b.phone || null, b.email || null, b.notes || null],
    )
    return { contractor: c }
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: unknown) {
    parse(Id, id)
    const b = parse(EditContractor, body)
    if (b.name && (await this.db.one('select 1 from contractors where lower(name) = lower($1) and id <> $2', [b.name, id]))) throw new ConflictException('A contractor with that name already exists.')
    const sets: string[] = []
    const params: unknown[] = [id]
    const put = (col: string, v: unknown) => (params.push(v), sets.push(`${col} = $${params.length}`))
    if (b.name !== undefined) put('name', b.name)
    if (b.contactName !== undefined) put('contact_name', b.contactName || null)
    if (b.phone !== undefined) put('phone', b.phone || null)
    if (b.email !== undefined) put('email', b.email || null)
    if (b.notes !== undefined) put('notes', b.notes || null)
    if (!sets.length) return { ok: true }
    const c = await this.db.one(`update contractors set ${sets.join(', ')} where id = $1 returning id, name, contact_name, phone, email, notes, active`, params)
    if (!c) throw new NotFoundException('Contractor not found.')
    return { contractor: c }
  }

  /** Switch off a contractor that stopped working on the pilot. Its collectors keep the link (for past scorecards) until moved. */
  @Post(':id/deactivate')
  @HttpCode(200)
  async deactivate(@Param('id') id: string) {
    parse(Id, id)
    if (!(await this.db.one('update contractors set active = false where id = $1 returning id', [id]))) throw new NotFoundException('Contractor not found.')
    return { ok: true }
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  async reactivate(@Param('id') id: string) {
    parse(Id, id)
    if (!(await this.db.one('update contractors set active = true where id = $1 returning id', [id]))) throw new NotFoundException('Contractor not found.')
    return { ok: true }
  }
}
