/* The audit log for the dashboard: search, download, and check that nothing was changed */
import { Controller, Get, Inject, Query, Res, UseGuards } from '@nestjs/common'
import type { Response } from 'express'
import { z } from 'zod'
import { AdminGuard } from '../auth'
import { verifyAudit } from '../audit'
import { Db } from '../db'
import { parse, toCsv } from '../lib'

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const ListQuery = z.object({
  from: Day.optional(),
  to: Day.optional(),
  actor: z.string().uuid().optional(),
  kind: z.enum(['admin', 'collector', 'system']).optional(),
  entity: z.string().max(40).optional(),
  entityId: z.string().max(80).optional(),
  q: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  format: z.enum(['csv']).optional(),
})

// Abuja is UTC+1 all year
const startOf = (d: string) => new Date(`${d}T00:00:00+01:00`)

@Controller('api/audit')
@UseGuards(AdminGuard)
export class AuditController {
  constructor(@Inject(Db) private readonly db: Db) {}

  @Get()
  async list(@Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const qy = parse(ListQuery, query)
    const params: unknown[] = []
    const where: string[] = []
    if (qy.from) where.push(`at >= $${params.push(startOf(qy.from))}`)
    if (qy.to) where.push(`at < $${params.push(new Date(startOf(qy.to).getTime() + 24 * 3600_000))}`)
    if (qy.actor) where.push(`actor_id = $${params.push(qy.actor)}`)
    if (qy.kind) where.push(`actor_kind = $${params.push(qy.kind)}`)
    if (qy.entity) where.push(`entity = $${params.push(qy.entity)}`)
    if (qy.entityId) where.push(`entity_id = $${params.push(qy.entityId)}`)
    if (qy.q?.trim()) where.push(`(lower(summary) like $${params.push(`%${qy.q.trim().toLowerCase()}%`)} or lower(actor_name) like $${params.length} or lower(action) like $${params.length})`)
    const w = where.length ? `where ${where.join(' and ')}` : ''
    const csv = qy.format === 'csv'
    const total = (await this.db.one<{ n: number }>(`select count(*)::int as n from audit_log ${w}`, params))!.n
    const { rows } = await this.db.query(
      `select id, at, actor_kind, actor_id, actor_name, action, entity, entity_id, summary, before, after, hash
         from audit_log ${w} order by id desc limit ${csv ? 100000 : (qy.limit ?? 100)} offset ${csv ? 0 : (qy.offset ?? 0)}`,
      params,
    )
    const entries = rows.map((r: any) => ({ ...r, id: Number(r.id), before: r.before ? JSON.parse(r.before) : null, after: r.after ? JSON.parse(r.after) : null }))
    if (!csv) {
      const actors = (await this.db.query(`select distinct actor_id, actor_name, actor_kind from audit_log where actor_id is not null order by actor_name`)).rows
      return { total, entries, actors }
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="swas-audit-log-${new Date().toISOString().slice(0, 10)}.csv"`)
    return toCsv([
      ['Entry', 'When (UTC)', 'Who', 'Kind', 'What happened', 'Action', 'Record', 'Record ID', 'Before', 'After', 'Fingerprint'],
      ...entries.map((e) => [e.id, new Date(e.at).toISOString(), e.actor_name, e.actor_kind, e.summary, e.action, e.entity, e.entity_id, e.before ? JSON.stringify(e.before) : '', e.after ? JSON.stringify(e.after) : '', e.hash]),
    ])
  }

  /** Recompute every fingerprint: ok means no entry was edited or removed since it was written */
  @Get('verify')
  verify() {
    return verifyAudit(this.db)
  }
}
